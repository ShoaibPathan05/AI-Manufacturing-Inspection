"""Comprehensive tests for conveyor-belt video validation, tracking, ML inspection, storage, and PDF reports."""

from __future__ import annotations

import io
import os
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cv2
import jwt
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.db.session import check_database_connectivity, get_engine
from app.main import create_app
from app.models.factory import Factory, User
from app.models.inspection import Inspection
from app.models.product import Product
from app.models.report import Report
from app.models.video_inspection import TrackedProduct, VideoInspection
from app.services.video.processor import extract_and_track_products
from app.services.video.validator import validate_video_upload


class _FakeUpload:
    def __init__(self, filename: str, content_type: str, data: bytes) -> None:
        self.filename = filename
        self.content_type = content_type
        self._buf = io.BytesIO(data)

    async def read(self, size: int = -1) -> bytes:
        return self._buf.read(size)


def _make_conveyor_video_bytes(
    *,
    ext: str = ".mp4",
    fourcc_str: str = "mp4v",
    width: int = 320,
    height: int = 240,
    fps: float = 10.0,
    num_frames: int = 24,
    include_occlusion: bool = False,
) -> bytes:
    """Create a synthetic conveyor-belt video with 2 distinct moving products."""
    fd, tmp_path = tempfile.mkstemp(prefix="testvid-", suffix=ext)
    os.close(fd)
    try:
        fourcc = cv2.VideoWriter_fourcc(*fourcc_str)
        writer = cv2.VideoWriter(tmp_path, fourcc, fps, (width, height))
        if not writer.isOpened():
            pytest.skip(f"OpenCV VideoWriter codec {fourcc_str} unavailable in this environment.")

        for idx in range(num_frames):
            # Dark conveyor belt background
            frame = np.full((height, width, 3), 38, dtype=np.uint8)
            # Product 1 moves left-to-right in frames 0..14
            if idx < 15:
                if not (include_occlusion and idx in (5, 6)):
                    x1 = 20 + idx * 14
                    cv2.rectangle(frame, (x1, 40), (x1 + 60, 100), (210, 210, 210), -1)
                    cv2.line(frame, (x1 + 10, 50), (x1 + 50, 90), (40, 40, 220), 3)
            # Product 2 appears later in frames 12..23
            if idx >= 12:
                x2 = 20 + (idx - 12) * 16
                cv2.rectangle(frame, (x2, 140), (x2 + 65, 205), (190, 220, 190), -1)
            writer.write(frame)
        writer.release()
        return Path(tmp_path).read_bytes()
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


@pytest.mark.asyncio
async def test_video_validation_formats_and_errors() -> None:
    mp4_bytes = _make_conveyor_video_bytes(ext=".mp4", fourcc_str="mp4v", num_frames=8)
    avi_bytes = _make_conveyor_video_bytes(ext=".avi", fourcc_str="MJPG", num_frames=8)
    mov_bytes = _make_conveyor_video_bytes(ext=".mov", fourcc_str="mp4v", num_frames=8)

    res_mp4 = await validate_video_upload(_FakeUpload("belt.mp4", "video/mp4", mp4_bytes))
    assert res_mp4.extension == ".mp4"
    assert res_mp4.width == 320 and res_mp4.height == 240

    res_avi = await validate_video_upload(_FakeUpload("belt.avi", "video/x-msvideo", avi_bytes))
    assert res_avi.extension == ".avi"

    res_mov = await validate_video_upload(_FakeUpload("belt.mov", "video/quicktime", mov_bytes))
    assert res_mov.extension == ".mov"

    with pytest.raises(AppError) as exc_ext:
        await validate_video_upload(_FakeUpload("belt.mkv", "video/x-matroska", mp4_bytes))
    assert exc_ext.value.status_code == 400

    with pytest.raises(AppError) as exc_empty:
        await validate_video_upload(_FakeUpload("empty.mp4", "video/mp4", b""))
    assert exc_empty.value.status_code == 400

    with pytest.raises(AppError) as exc_corrupt:
        await validate_video_upload(_FakeUpload("bad.mp4", "video/mp4", b"not-a-valid-video-stream"))
    assert exc_corrupt.value.status_code == 400

    with pytest.raises(AppError) as exc_big:
        await validate_video_upload(
            _FakeUpload("big.mp4", "video/mp4", mp4_bytes), max_size_bytes=100
        )
    assert exc_big.value.status_code == 413


def test_video_tracking_deduplication_and_occlusion() -> None:
    mp4_bytes = _make_conveyor_video_bytes(
        ext=".mp4", fourcc_str="mp4v", num_frames=24, fps=10.0, include_occlusion=True
    )
    fd, tmp_path = tempfile.mkstemp(prefix="track-", suffix=".mp4")
    os.close(fd)
    try:
        Path(tmp_path).write_bytes(mp4_bytes)
        out = extract_and_track_products(Path(tmp_path), sample_fps=5.0, blur_threshold=5.0)
        assert out.sampled_frames >= 8
        assert len(out.tracks) == 2
        labels = [t.tracking_label for t in out.tracks]
        assert labels == ["PRODUCT-0001", "PRODUCT-0002"]
        assert all(len(t.crop_jpeg_bytes) > 0 for t in out.tracks)
        assert out.tracks[0].last_timestamp_sec >= out.tracks[0].first_timestamp_sec
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


@pytest.mark.postgres
def test_video_inspection_end_to_end_workflow(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")

    settings = get_settings()
    if "test" not in (settings.effective_database_url or "").lower():
        pytest.fail("Refusing PostgreSQL test outside test database.")

    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "storage"))
    get_settings.cache_clear()
    test_settings = get_settings()

    factory_id = uuid.uuid4()
    user_id = uuid.uuid4()
    with Session(get_engine()) as session:
        session.add(Factory(id=factory_id, name=f"Video Plant {factory_id.hex[:6]}", settings={}))
        session.add(
            User(
                id=user_id,
                factory_id=factory_id,
                name="Video Inspector",
                email=f"vid-{user_id.hex[:6]}@test.local",
                role="admin",
            )
        )
        session.commit()

    token = jwt.encode(
        {
            "sub": str(user_id),
            "factory_id": str(factory_id),
            "role": "admin",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        test_settings.SECRET_KEY,
        algorithm=test_settings.JWT_ALGORITHM,
    )
    headers = {"Authorization": f"Bearer {token}"}

    mp4_bytes = _make_conveyor_video_bytes(ext=".mp4", fourcc_str="mp4v", num_frames=20, fps=10.0)
    app = create_app(test_settings)
    video_id: str | None = None
    try:
        with TestClient(app) as client:
            up_resp = client.post(
                "/api/v1/videos",
                headers=headers,
                data={"product_family": "electronic_pcbs", "auto_start": "false"},
                files={"video": ("conveyor_run.mp4", mp4_bytes, "video/mp4")},
            )
            assert up_resp.status_code == 201, up_resp.text
            video_id = up_resp.json()["data"]["video_id"]
            assert up_resp.json()["data"]["status"] == "UPLOADED"

            start_resp = client.post(f"/api/v1/videos/{video_id}/start", headers=headers)
            assert start_resp.status_code == 202, start_resp.text

            detail_resp = client.get(f"/api/v1/videos/{video_id}", headers=headers)
            assert detail_resp.status_code == 200, detail_resp.text
            detail = detail_resp.json()["data"]
            assert detail["status"] in ("COMPLETED", "PARTIALLY_COMPLETED")
            assert detail["progress_percent"] == 100.0
            assert detail["total_products_detected"] >= 1
            assert len(detail["products"]) == detail["total_products_detected"], detail["summary"]

            first_prod = detail["products"][0]
            assert first_prod["tracking_label"] == "PRODUCT-0001"
            assert first_prod["crop_image_url"] is not None
            assert first_prod["explanation"]

            crop_resp = client.get(first_prod["crop_image_url"])
            assert crop_resp.status_code == 200
            assert crop_resp.headers["content-type"] == "image/jpeg"

            prods_resp = client.get(f"/api/v1/videos/{video_id}/products", headers=headers)
            assert prods_resp.status_code == 200
            assert len(prods_resp.json()["data"]) == detail["total_products_detected"]

            one_resp = client.get(
                f"/api/v1/videos/{video_id}/products/PRODUCT-0001", headers=headers
            )
            assert one_resp.status_code == 200

            rep_resp = client.get(f"/api/v1/videos/{video_id}/report", headers=headers)
            assert rep_resp.status_code == 200
            rep_data = rep_resp.json()["data"]
            assert rep_data["status"] == "completed"
            assert rep_data["download_url"] is not None

            pdf_resp = client.get(rep_data["download_url"])
            assert pdf_resp.status_code == 200
            assert pdf_resp.content[:4] == b"%PDF"

            list_resp = client.get("/api/v1/videos", headers=headers)
            assert list_resp.status_code == 200
            assert any(item["video_id"] == video_id for item in list_resp.json()["data"])
    finally:
        with Session(get_engine()) as session:
            if video_id is not None:
                session.execute(delete(TrackedProduct).where(TrackedProduct.video_inspection_id == uuid.UUID(video_id)))
            session.execute(delete(VideoInspection).where(VideoInspection.factory_id == factory_id))
            session.execute(delete(Report).where(Report.factory_id == factory_id))
            session.execute(delete(Inspection).where(Inspection.factory_id == factory_id))
            session.execute(delete(Product).where(Product.factory_id == factory_id))
            session.execute(delete(User).where(User.factory_id == factory_id))
            session.execute(delete(Factory).where(Factory.id == factory_id))
            session.commit()


@pytest.mark.postgres
def test_video_real_visa_pcb1_patchcore_inference(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Verify real PatchCore + YOLO26s inference on an uploaded conveyor video with a real VisA PCB1 image."""
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")

    settings = get_settings()
    if "test" not in (settings.effective_database_url or "").lower():
        pytest.fail("Refusing PostgreSQL test outside test database.")

    pcb_good_dir = (
        settings.AI_MODEL_ROOT / "datasets" / "patchcore" / "visa_pcb1__top_down" / "test" / "good"
    )
    pcb_manifest = (
        settings.AI_MODEL_ROOT / "manifests" / "patchcore-visa-pcb1-top-down__v1.0.0.json"
    )
    if not pcb_good_dir.is_dir() or not pcb_manifest.is_file():
        pytest.skip("VisA PCB1 dataset or PatchCore manifest not present on disk.")

    sample_imgs = sorted(pcb_good_dir.glob("*"))
    if not sample_imgs:
        pytest.skip("No VisA PCB1 test image found.")
    pcb_bgr = cv2.imread(str(sample_imgs[0]))
    assert pcb_bgr is not None
    pcb_resized = cv2.resize(pcb_bgr, (220, 160))

    # Build a conveyor video placing the real VisA PCB1 image moving across a dark belt.
    fd, tmp_vid = tempfile.mkstemp(prefix="realpcb-", suffix=".mp4")
    os.close(fd)
    try:
        writer = cv2.VideoWriter(tmp_vid, cv2.VideoWriter_fourcc(*"mp4v"), 10.0, (400, 300))
        assert writer.isOpened()
        for i in range(10):
            frame = np.full((300, 400, 3), 25, dtype=np.uint8)
            x0 = 20 + i * 14
            frame[70:230, x0 : x0 + 220] = pcb_resized
            writer.write(frame)
        writer.release()
        vid_bytes = Path(tmp_vid).read_bytes()
    finally:
        if os.path.exists(tmp_vid):
            os.remove(tmp_vid)

    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "storage"))
    get_settings.cache_clear()
    test_settings = get_settings()

    factory_id = uuid.uuid4()
    user_id = uuid.uuid4()
    with Session(get_engine()) as session:
        session.add(Factory(id=factory_id, name=f"RealPCB Plant {factory_id.hex[:6]}", settings={}))
        session.add(
            User(
                id=user_id,
                factory_id=factory_id,
                name="PCB Inspector",
                email=f"pcb-{user_id.hex[:6]}@test.local",
                role="admin",
            )
        )
        session.commit()

    token = jwt.encode(
        {
            "sub": str(user_id),
            "factory_id": str(factory_id),
            "role": "admin",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        test_settings.SECRET_KEY,
        algorithm=test_settings.JWT_ALGORITHM,
    )
    headers = {"Authorization": f"Bearer {token}"}

    app = create_app(test_settings)
    video_id: str | None = None
    try:
        with TestClient(app) as client:
            up_resp = client.post(
                "/api/v1/videos",
                headers=headers,
                data={
                    "product_family": "electronic_pcbs",
                    "product_profile": "visa_pcb1",
                    "camera_view": "top_down",
                    "auto_start": "true",
                },
                files={"video": ("pcb_conveyor.mp4", vid_bytes, "video/mp4")},
            )
            assert up_resp.status_code == 201, up_resp.text
            video_id = up_resp.json()["data"]["video_id"]

            detail_resp = client.get(f"/api/v1/videos/{video_id}", headers=headers)
            assert detail_resp.status_code == 200, detail_resp.text
            detail = detail_resp.json()["data"]
            assert detail["status"] == "COMPLETED"
            assert detail["total_products_detected"] >= 1
            prod = detail["products"][0]
            assert prod["model_info"]["models"]["unknown_anomaly"]["inference_status"] == "success"
            assert prod["anomaly_score"] is not None
            assert prod["quality_score"] is not None
            assert prod["decision"] in ("PASS", "FAIL", "MANUAL_REVIEW")
    finally:
        with Session(get_engine()) as session:
            if video_id is not None:
                session.execute(
                    delete(TrackedProduct).where(TrackedProduct.video_inspection_id == uuid.UUID(video_id))
                )
            session.execute(delete(VideoInspection).where(VideoInspection.factory_id == factory_id))
            session.execute(delete(Report).where(Report.factory_id == factory_id))
            session.execute(delete(Inspection).where(Inspection.factory_id == factory_id))
            session.execute(delete(Product).where(Product.factory_id == factory_id))
            session.execute(delete(User).where(User.factory_id == factory_id))
            session.execute(delete(Factory).where(Factory.id == factory_id))
            session.commit()


def test_yolo26s_onnx_autoloads_coco_names_and_runs_inference() -> None:
    """Verify YOLO26s ONNX loads embedded 80 COCO class names automatically and detects real bottle."""
    settings = get_settings()
    yolo_onnx = (settings.AI_MODEL_ROOT / "weights" / "pretrained" / "yolo26s.onnx").resolve()
    sample_img = (
        Path(__file__).resolve().parents[3]
        / "frontend"
        / "src"
        / "assets"
        / "samples"
        / "clear-bottle-sample.jpg"
    )
    if not yolo_onnx.is_file() or not sample_img.is_file():
        pytest.skip("yolo26s.onnx or sample bottle image unavailable.")

    import sys

    if str((settings.AI_MODEL_ROOT / "src").resolve()) not in sys.path:
        sys.path.insert(0, str((settings.AI_MODEL_ROOT / "src").resolve()))
    from ai_model.yolo.onnx_runner import get_cached_yolo_detector

    det = get_cached_yolo_detector(str(yolo_onnx))
    assert det.is_coco_pretrained is True
    assert len(det.class_mapping) == 80

    bgr = cv2.imread(str(sample_img))
    assert bgr is not None
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    out = det.predict(rgb, confidence_threshold=0.25)
    assert any(d.defect_type == "bottle" and d.confidence >= 0.40 for d in out.detections)


def test_processor_rejects_corrupted_zero_frame_video(tmp_path: Path) -> None:
    """Corrupted or 0-frame video files must raise an error rather than returning empty success."""
    bad_file = tmp_path / "corrupt.mp4"
    bad_file.write_bytes(b"not-a-valid-mp4-stream-0000")
    with pytest.raises(ValueError):
        extract_and_track_products(bad_file)


def test_video_real_normal_vs_anomalous_visa_pcb1_pipeline(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """End-to-end test: real Normal + Anomalous VisA PCB1 products on conveyor -> tracking, multi-obs PatchCore, heatmaps, PDF."""
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")

    settings = get_settings()
    if "test" not in (settings.effective_database_url or "").lower():
        pytest.fail("Refusing PostgreSQL test outside test database.")

    pcb_base = settings.AI_MODEL_ROOT / "datasets" / "raw" / "visa_extracted" / "pcb1" / "Data" / "Images"
    normal_img_path = pcb_base / "Normal" / "0000.JPG"
    anom_img_path = pcb_base / "Anomaly" / "001.JPG"
    pcb_manifest = (
        settings.AI_MODEL_ROOT / "manifests" / "patchcore-visa-pcb1-top-down__v1.0.0.json"
    )
    if not normal_img_path.is_file() or not anom_img_path.is_file() or not pcb_manifest.is_file():
        pytest.skip("VisA PCB1 Normal/Anomaly images or manifest not present on disk.")

    norm_bgr = cv2.resize(cv2.imread(str(normal_img_path)), (320, 320))
    anom_bgr = cv2.resize(cv2.imread(str(anom_img_path)), (320, 320))

    fd, tmp_vid = tempfile.mkstemp(prefix="realpcb_dual-", suffix=".mp4")
    os.close(fd)
    try:
        writer = cv2.VideoWriter(tmp_vid, cv2.VideoWriter_fourcc(*"mp4v"), 10.0, (720, 480))
        assert writer.isOpened()
        for i in range(32):
            frame = np.full((480, 720, 3), 24, dtype=np.uint8)
            if i < 12:
                x1 = 10 + i * 30
                frame[80:400, x1 : x1 + 320] = norm_bgr
            if i >= 20:
                x2 = 10 + (i - 20) * 30
                frame[80:400, x2 : x2 + 320] = anom_bgr
            writer.write(frame)
        writer.release()
        vid_bytes = Path(tmp_vid).read_bytes()
    finally:
        if os.path.exists(tmp_vid):
            os.remove(tmp_vid)

    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "storage"))
    get_settings.cache_clear()
    test_settings = get_settings()

    factory_id = uuid.uuid4()
    user_id = uuid.uuid4()
    with Session(get_engine()) as session:
        session.add(Factory(id=factory_id, name=f"DualPCB Plant {factory_id.hex[:6]}", settings={}))
        session.add(
            User(
                id=user_id,
                factory_id=factory_id,
                name="DualPCB Inspector",
                email=f"dual-{user_id.hex[:6]}@test.local",
                role="admin",
            )
        )
        session.commit()

    token = jwt.encode(
        {
            "sub": str(user_id),
            "factory_id": str(factory_id),
            "role": "admin",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        test_settings.SECRET_KEY,
        algorithm=test_settings.JWT_ALGORITHM,
    )
    headers = {"Authorization": f"Bearer {token}"}

    app = create_app(test_settings)
    video_id: str | None = None
    try:
        with TestClient(app) as client:
            up_resp = client.post(
                "/api/v1/videos",
                headers=headers,
                data={
                    "product_family": "electronic_pcbs",
                    "product_profile": "visa_pcb1",
                    "camera_view": "top_down",
                    "sample_fps": "5.0",
                    "auto_start": "false",
                },
                files={"video": ("dual_pcb_conveyor.mp4", vid_bytes, "video/mp4")},
            )
            assert up_resp.status_code == 201, up_resp.text
            video_id = up_resp.json()["data"]["video_id"]

            start_resp = client.post(f"/api/v1/videos/{video_id}/start", headers=headers)
            assert start_resp.status_code == 202, start_resp.text

            detail_resp = client.get(f"/api/v1/videos/{video_id}", headers=headers)
            assert detail_resp.status_code == 200, detail_resp.text
            detail = detail_resp.json()["data"]
            assert detail["status"] == "COMPLETED"
            assert detail["summary"]["current_stage"] == "COMPLETED"
            assert detail["summary"]["total_decoded_frames"] >= 20
            assert detail["total_products_detected"] == 2

            products = detail["products"]
            assert len(products) == 2
            p_norm, p_anom = products[0], products[1]
            assert p_norm["tracking_label"] == "PRODUCT-0001"
            assert p_anom["tracking_label"] == "PRODUCT-0002"
            assert p_norm["heatmap_image_url"] is not None
            assert p_anom["heatmap_image_url"] is not None
            assert p_norm["anomaly_score"] < p_anom["anomaly_score"]
            assert p_norm["scoring_breakdown"]["observation_count"] >= 2
            assert p_anom["scoring_breakdown"]["observation_count"] >= 2
            assert p_norm["scoring_breakdown"]["status_label"] == "Normal"
            assert p_anom["scoring_breakdown"]["status_label"] == "Anomaly Detected"
            assert p_norm["quality_score"] == 100.0
            assert p_anom["quality_score"] < 100.0
            assert p_norm["decision"] in ("PASS", "MANUAL_REVIEW")
            assert p_anom["decision"] in ("FAIL", "MANUAL_REVIEW")

            rep_resp = client.get(f"/api/v1/videos/{video_id}/report", headers=headers)
            assert rep_resp.status_code == 200
            rep_url = rep_resp.json()["data"]["download_url"]
            assert rep_url
            pdf_resp = client.get(rep_url)
            assert pdf_resp.status_code == 200 and pdf_resp.content[:4] == b"%PDF"
    finally:
        with Session(get_engine()) as session:
            if video_id is not None:
                session.execute(
                    delete(TrackedProduct).where(TrackedProduct.video_inspection_id == uuid.UUID(video_id))
                )
            session.execute(delete(VideoInspection).where(VideoInspection.factory_id == factory_id))
            session.execute(delete(Report).where(Report.factory_id == factory_id))
            session.execute(delete(Inspection).where(Inspection.factory_id == factory_id))
            session.execute(delete(Product).where(Product.factory_id == factory_id))
            session.execute(delete(User).where(User.factory_id == factory_id))
            session.execute(delete(Factory).where(Factory.id == factory_id))
            session.commit()
