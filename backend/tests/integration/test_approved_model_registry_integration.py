"""Backend integration test verifying YOLO26s & PatchCore manifest resolution and fallback safety."""

from __future__ import annotations

import io
import uuid
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image

from app.core.config import Settings
from app.integrations.ai_model.anomaly import FileSystemPatchCoreAdapter
from app.integrations.ai_model.contracts import ProductInferenceContext
from app.integrations.ai_model.known_defects import FileSystemYOLOAdapter
from app.integrations.ai_model.orchestrator import InferenceOrchestrator
from app.integrations.ai_model.preprocessing import preprocess_image_bytes
from app.integrations.ai_model.registry_bridge import ensure_ai_model_importable
from app.models.enums import ReferenceProfileStatus


def _img_bytes(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr.astype(np.uint8)).save(buf, format="PNG")
    return buf.getvalue()


def test_yolo26s_and_patchcore_approved_manifest_orchestration_with_fallback(tmp_path: Path) -> None:
    ensure_ai_model_importable()
    from ai_model.patchcore import (
        build_coreset_memory_bank_from_good_images,
        calibrate_and_evaluate_patchcore_bank,
    )
    from ai_model.registry import (
        InputDimensions,
        ModelManifest,
        MultiProductModelRegistry,
        compute_sha256,
    )
    from ai_model.yolo import YoloBoxDetection, YoloOnnxOutput

    ai_root = tmp_path / "ai-model"
    manifests_dir = ai_root / "manifests"
    weights_dir = ai_root / "weights" / "electronic_pcbs"
    weights_dir.mkdir(parents=True, exist_ok=True)
    onnx_file = weights_dir / "yolo26s_best.onnx"
    onnx_file.write_bytes(b"yolo26s-onnx-bytes-for-registry-check")

    # 1. Register approved YOLO26s manifest for electronic_pcbs
    registry = MultiProductModelRegistry(manifests_dir=manifests_dir)
    yolo_manifest = ModelManifest(
        model_id="yolo26s-electronic-pcbs",
        model_version="v1.0.0",
        model_type="yolo_known_defect",
        artifact_format="onnx",
        product_families=["electronic_pcbs"],
        product_profiles=["pcb-line-1"],
        camera_views=["top_down"],
        framework_version="ultralytics-8.3.0:yolo26s",
        input_dimensions=InputDimensions(width=640, height=640),
        preprocessing_version="exif-rgb-v1",
        defect_class_mapping={0: "solder_defect"},
        dataset_version="visa-pcb-v1",
        training_date=datetime.now(timezone.utc),
        validation_metrics={"mAP@50": 0.91},
        calibrated_thresholds={"confidence_threshold": 0.25, "iou_threshold": 0.50},
        artifact_checksum=compute_sha256(onnx_file),
        artifact_path="weights/electronic_pcbs/yolo26s_best.onnx",
        status="validated",
    )
    registry.register_manifest(yolo_manifest)
    registry.approve_manifest("yolo26s-electronic-pcbs", "v1.0.0")

    # 2. Build + calibrate + approve real PatchCore NPZ coreset for electronic_pcbs / pcb-line-1
    pc_ds = ai_root / "datasets" / "patchcore" / "pcb_line_1"
    for sub in ("train/good", "validation/good", "validation/defect", "test/good", "test/defect"):
        (pc_ds / sub).mkdir(parents=True, exist_ok=True)

    rng = np.random.default_rng(11)

    def _rand_clean(seed_offset: int) -> np.ndarray:
        r = np.random.default_rng(100 + seed_offset)
        return r.integers(90, 118, size=(64, 64, 3), dtype=np.uint8)

    def _rand_bad(seed_offset: int) -> np.ndarray:
        arr = _rand_clean(seed_offset).copy()
        arr[14:46, 14:46] = [245, 20, 20]
        return arr

    for idx in range(3):
        Image.fromarray(_rand_clean(idx)).save(pc_ds / "train" / "good" / f"g_{idx}.png")
    Image.fromarray(_rand_clean(10)).save(pc_ds / "validation" / "good" / "vg.png")
    Image.fromarray(_rand_bad(11)).save(pc_ds / "validation" / "defect" / "vd.png")
    Image.fromarray(_rand_clean(20)).save(pc_ds / "test" / "good" / "tg.png")
    bad = _rand_bad(21)
    Image.fromarray(bad).save(pc_ds / "test" / "defect" / "td.png")
    (pc_ds / "dataset_manifest.json").write_text(
        '{"dataset_id":"pcb1","dataset_version":"v1","product_family":"electronic_pcbs","product_profile":"pcb-line-1","camera_view":"top_down","normal_only_train":true,"licenses":[{"source_name":"test-fixture","source_url":"https://example.invalid/pcb","license_name":"CC-BY-4.0","commercial_use_allowed":true}]}',
        encoding="utf-8",
    )

    build_coreset_memory_bank_from_good_images(
        dataset_dir=pc_ds,
        output_dir=ai_root / "patchcore_artifacts" / "pcb_line_1",
        model_id="patchcore-pcb-line-1",
        model_version="v1.0.0",
        image_size=(64, 64),
        patch_grid=8,
        coreset_ratio=0.50,
        manifests_dir=manifests_dir,
    )
    calibrate_and_evaluate_patchcore_bank(
        dataset_dir=pc_ds,
        model_id="patchcore-pcb-line-1",
        model_version="v1.0.0",
        manifests_dir=manifests_dir,
        ai_model_root=ai_root,
    )

    settings = Settings(
        _env_file=None,
        APP_ENV="test",
        DATABASE_URL="postgresql+psycopg2://u:p@localhost:5432/db",
        SECRET_KEY="test-secret-key-at-least-32-chars",
        AI_MODEL_ROOT=ai_root,
        YOLO_MODEL_PATH=onnx_file,
        PATCHCORE_ARTIFACTS_DIR=ai_root / "patchcore_artifacts",
    )
    orchestrator = InferenceOrchestrator(
        known_detector=FileSystemYOLOAdapter(settings=settings),
        anomaly_detector=FileSystemPatchCoreAdapter(settings=settings),
    )

    # Mock OnnxYoloDetector session while PatchCore executes real NPZ runtime
    class _StubYoloRuntime:
        def __init__(self, *_a, **_kw):
            pass

        def predict(self, _rgb, *, confidence_threshold=0.25):
            return YoloOnnxOutput(
                detections=[
                    YoloBoxDetection(
                        class_id=0,
                        defect_type="solder_defect",
                        confidence=0.92,
                        x=0.2,
                        y=0.2,
                        width=0.3,
                        height=0.3,
                    )
                ],
                duration_ms=8.4,
                input_size=(640, 640),
            )

    pcb_id = uuid.uuid4()
    pcb_ctx = ProductInferenceContext(
        product_id=pcb_id,
        product_code="PCB-1",
        category="electronic_pcbs",
        inspection_criteria={"product_family": "electronic_pcbs", "product_profile": "pcb-line-1", "camera_view": "top_down"},
    )
    with patch("ai_model.yolo.onnx_runner.OnnxYoloDetector", _StubYoloRuntime):
        res = orchestrator.run(
            preprocess_image_bytes(_img_bytes(bad)),
            product_id=pcb_id,
            reference_profile_status=ReferenceProfileStatus.READY,
            product_context=pcb_ctx,
            settings=settings,
        )

    assert res.overall_status == "success"
    assert res.known_result.model_name == "YOLO26s"
    assert res.known_result.model_version == "v1.0.0"
    assert len(res.known_result.detections) == 1
    assert res.known_result.detections[0].evidence_image_bytes[:2] == b"\xff\xd8"
    assert res.anomaly_result.model_name == "PatchCore"
    assert res.anomaly_result.model_version == "v1.0.0"
    assert len(res.anomaly_result.anomalies) == 1
    assert res.anomaly_result.anomalies[0].heatmap_bytes[:4] == b"\x89PNG"

    # Incompatible family -> strictly unavailable -> safe MANUAL_REVIEW boundary preserved
    textile_id = uuid.uuid4()
    textile_ctx = ProductInferenceContext(
        product_id=textile_id,
        product_code="TEX-1",
        category="textile_fabric",
        inspection_criteria={"product_family": "textile_fabric", "camera_view": "top_down"},
    )
    unavail = orchestrator.run(
        preprocess_image_bytes(_img_bytes(bad)),
        product_id=textile_id,
        reference_profile_status=ReferenceProfileStatus.READY,
        product_context=textile_ctx,
        settings=settings,
    )
    assert unavail.overall_status == "unavailable"
    assert unavail.known_result.inference_status == "unavailable"
    assert unavail.anomaly_result.inference_status == "unavailable"


def test_real_approved_patchcore_artifact_inference_with_ready_context() -> None:
    """Exercise the real approved VisA PCB1 PatchCore NPZ artifact on a real dataset image."""
    repo_root = Path(__file__).resolve().parents[3]
    ai_root = repo_root / "ai-model"
    sample = ai_root / "datasets" / "patchcore" / "visa_pcb1__top_down" / "test" / "defect" / "050.JPG"
    assert sample.is_file(), f"Real VisA sample image missing: {sample}"

    settings = Settings(
        _env_file=None,
        APP_ENV="test",
        DATABASE_URL="postgresql+psycopg2://u:p@localhost:5432/db",
        SECRET_KEY="test-secret-key-at-least-32-chars",
        AI_MODEL_ROOT=ai_root,
        PATCHCORE_ARTIFACTS_DIR=ai_root / "patchcore_artifacts",
    )
    adapter = FileSystemPatchCoreAdapter(settings=settings)
    image = preprocess_image_bytes(sample.read_bytes())

    product_id = uuid.uuid4()
    context = ProductInferenceContext(
        product_id=product_id,
        product_code="PCB-REAL-1",
        category="electronic_pcbs",
        inspection_criteria={
            "product_family": "electronic_pcbs",
            "product_profile": "visa_pcb1",
            "camera_view": "top_down",
        },
    )

    result = adapter.predict(
        image,
        product_id=product_id,
        reference_profile_status=ReferenceProfileStatus.READY,
        anomaly_threshold=0.5,
        product_context=context,
    )

    assert result.inference_status == "success", result.warnings
    assert result.model_name == "PatchCore"
    assert result.model_version == "v1.0.0"
    assert result.parameters["model_id"] == "patchcore-visa-pcb1-top-down"
    assert result.parameters["artifact_checksum"] == (
        "d58536ca8f3ab87ed68f86911365d4e4848cc32053b4c8f3e60dee9701deabd3"
    )
    assert abs(float(result.parameters["anomaly_threshold"]) - 0.415692) < 1e-9
    assert len(result.anomalies) == 1
    anomaly = result.anomalies[0]
    assert anomaly.anomaly_score > 0.415692
    assert abs(anomaly.anomaly_score - float(result.parameters["observed_image_anomaly_score"])) < 1e-12
    assert anomaly.bbox is not None
    assert anomaly.mask_pixel_count and anomaly.mask_pixel_count > 0
    assert anomaly.heatmap_bytes is not None and anomaly.heatmap_bytes[:8] == b"\x89PNG\r\n\x1a\n"
    assert anomaly.defect_type == "Unknown anomaly"

    # Wrong camera view must not fall back to a top-down memory bank.
    wrong_view = ProductInferenceContext(
        product_id=uuid.uuid4(),
        product_code="PCB-REAL-1",
        category="electronic_pcbs",
        inspection_criteria={
            "product_family": "electronic_pcbs",
            "product_profile": "visa_pcb1",
            "camera_view": "side_view",
        },
    )
    unavailable_view = adapter.predict(
        image,
        product_id=wrong_view.product_id,
        reference_profile_status=ReferenceProfileStatus.READY,
        anomaly_threshold=0.5,
        product_context=wrong_view,
    )
    assert unavailable_view.inference_status == "unavailable"
    assert unavailable_view.anomalies == []
    assert any("side_view" in w or "camera_view" in w for w in unavailable_view.warnings)
