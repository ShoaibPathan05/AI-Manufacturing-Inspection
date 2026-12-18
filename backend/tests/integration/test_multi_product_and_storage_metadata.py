"""Integration tests for multi-product AI registry isolation, multi-bucket storage, DB metadata, and Supabase mocks."""

from __future__ import annotations

import io
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import numpy as np
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import delete, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import check_database_connectivity, get_engine
from app.integrations.ai_model.registry_bridge import ensure_ai_model_importable
from app.main import create_app
from app.models.batch import Batch
from app.models.enums import ReferenceProfileStatus
from app.models.factory import Factory, User
from app.models.inspection import Defect, Inspection
from app.models.product import Product
from app.models.quality_rule import QualityRuleVersion
from app.models.report import Report
from app.services.storage import (
    BUCKET_INSPECTION_EVIDENCE,
    BUCKET_INSPECTION_IMAGES,
    BUCKET_INSPECTION_REPORTS,
    BUCKET_REFERENCE_IMAGES,
    SupabaseStorageBackend,
    build_scoped_object_key,
    get_storage_backend,
    reset_storage_backend,
)


def _png_bytes(size: tuple[int, int] = (64, 64), color=(140, 140, 140)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color=color).save(buf, format="PNG")
    return buf.getvalue()


def _setup_test_factory(backend_root: Path) -> tuple[uuid.UUID, dict[str, str]]:
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")
    settings = get_settings()
    db_name = (make_url(settings.effective_database_url).database or "").lower()
    if "test" not in db_name:
        pytest.fail("Refusing integration test against non-test PostgreSQL database.")

    cfg = Config(str(backend_root / "alembic.ini"), stdout=io.StringIO())
    cfg.set_main_option("script_location", str(backend_root / "migrations"))
    command.upgrade(cfg, "head")

    import jwt

    factory_id = uuid.uuid4()
    admin_id = uuid.uuid4()
    with Session(get_engine()) as session:
        session.add(Factory(id=factory_id, name=f"MP Factory {factory_id.hex[:6]}", settings={}))
        session.add(
            User(
                id=admin_id,
                factory_id=factory_id,
                name="MP Admin",
                email=f"mp-{admin_id.hex[:8]}@example.local",
                role="admin",
            )
        )
        session.commit()

    from datetime import timedelta

    tok = jwt.encode(
        {
            "sub": str(admin_id),
            "factory_id": str(factory_id),
            "role": "admin",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        settings.SECRET_KEY,
        algorithm="HS256",
    )
    return factory_id, {"Authorization": f"Bearer {tok}"}


def _cleanup_factory(factory_id: uuid.UUID, storage) -> None:
    with Session(get_engine()) as session:
        for item in session.scalars(select(Inspection).where(Inspection.factory_id == factory_id)).all():
            try:
                storage.delete(item.image_storage_key)
            except Exception:
                pass
            for d in item.defects:
                for key in (d.evidence_storage_key, d.heatmap_storage_key):
                    if key:
                        try:
                            storage.delete(key)
                        except Exception:
                            pass
        for rep in session.scalars(select(Report).where(Report.factory_id == factory_id)).all():
            if rep.storage_key:
                try:
                    storage.delete(rep.storage_key)
                except Exception:
                    pass
        session.execute(delete(Report).where(Report.factory_id == factory_id))
        session.execute(delete(Inspection).where(Inspection.factory_id == factory_id))
        session.execute(delete(Batch).where(Batch.factory_id == factory_id))
        session.execute(delete(Product).where(Product.factory_id == factory_id))
        session.execute(delete(QualityRuleVersion).where(QualityRuleVersion.factory_id == factory_id))
        session.execute(delete(User).where(User.factory_id == factory_id))
        session.execute(delete(Factory).where(Factory.id == factory_id))
        session.commit()


def test_supabase_multi_bucket_routing_with_mocks() -> None:
    """Category C (Mocks): verify 4 private bucket routes without fake live cloud claim."""
    recorded_buckets: list[str] = []
    bucket_mock = MagicMock()
    bucket_mock.download.return_value = b"bytes-ok"
    bucket_mock.create_signed_url.return_value = {"signedURL": "https://supabase.test/signed/obj"}
    bucket_mock.remove.return_value = [{"name": "ok"}]

    def _from_bucket(bucket_name: str):
        recorded_buckets.append(bucket_name)
        return bucket_mock

    fake_client = SimpleNamespace(storage=SimpleNamespace(from_=_from_bucket))
    adapter = SupabaseStorageBackend(
        bucket="inspection-media",
        known_buckets=(
            BUCKET_INSPECTION_IMAGES,
            BUCKET_REFERENCE_IMAGES,
            BUCKET_INSPECTION_EVIDENCE,
            BUCKET_INSPECTION_REPORTS,
        ),
        client=fake_client,
    )

    targets = [
        (BUCKET_INSPECTION_IMAGES, "f1/p1/b1/i1/original.jpg", "image/jpeg"),
        (BUCKET_REFERENCE_IMAGES, "f1/p1/r1/image.png", "image/png"),
        (BUCKET_INSPECTION_EVIDENCE, "i1/patchcore_anomaly_map.png", "image/png"),
        (BUCKET_INSPECTION_REPORTS, "i1/report.pdf", "application/pdf"),
    ]
    for bucket, rel_key, mime in targets:
        full_key = build_scoped_object_key(bucket, rel_key)
        stored = adapter.put_bytes(full_key, b"bytes-ok", mime)
        assert stored.provider == "supabase"
        assert stored.bucket == bucket
        assert stored.object_key == rel_key
        assert adapter.get_signed_url(full_key) == "https://supabase.test/signed/obj"
        assert adapter.get_bytes(full_key) == b"bytes-ok"
        assert adapter.delete(full_key) is True

    assert set(recorded_buckets) == {
        BUCKET_INSPECTION_IMAGES,
        BUCKET_REFERENCE_IMAGES,
        BUCKET_INSPECTION_EVIDENCE,
        BUCKET_INSPECTION_REPORTS,
    }


@pytest.mark.postgres
def test_multi_product_patchcore_isolation_storage_metadata_and_feedback(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, backend_root: Path
) -> None:
    """Category A+D: Real PostgreSQL + real PatchCore NPZ pipeline test verifying strict product isolation."""
    ensure_ai_model_importable(get_settings())
    from ai_model.patchcore import build_coreset_memory_bank_from_good_images
    from ai_model.registry import MultiProductModelRegistry

    # Build a synthetic PatchCore dataset & memory bank specifically for BOT-250 / top_down.
    ai_tmp = tmp_path / "ai_model_tmp"
    ds = ai_tmp / "datasets" / "patchcore" / "bot_250"
    for sub in ("train/good", "validation/good", "validation/defect", "test/good", "test/defect"):
        (ds / sub).mkdir(parents=True, exist_ok=True)

    xs = np.linspace(0, 1, 128, dtype=np.float32)
    ys = np.linspace(0, 1, 128, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)

    def _plate(offset: float, flip: bool = False) -> np.ndarray:
        pat = (160 + 25 * np.sin(3.0 * gx + offset) + 12 * np.cos(2.0 * gy - offset)).astype(np.float32)
        if flip:
            pat = pat.T
        return np.clip(np.stack([pat, pat * 0.98, pat * 0.95], axis=-1), 0, 255).astype(np.uint8)

    rng = np.random.default_rng(11)
    for idx in range(5):
        img = np.clip(_plate(0.45 * idx, flip=(idx % 2 == 1)).astype(np.int16) + rng.integers(-2, 3, (128, 128, 3)), 0, 255).astype(np.uint8)
        Image.fromarray(img).save(ds / f"train/good/n_{idx}.png")

    val_g = _plate(0.2, flip=False)
    val_d = val_g.copy()
    val_d[40:76, 40:76] = [15, 15, 245]
    test_g = _plate(2.9, flip=True)
    test_d = test_g.copy()
    test_d[40:76, 40:76] = [20, 20, 240]

    Image.fromarray(val_g).save(ds / "validation/good/vg1.png")
    Image.fromarray(val_d).save(ds / "validation/defect/vd1.png")
    Image.fromarray(test_g).save(ds / "test/good/tg1.png")
    Image.fromarray(test_d).save(ds / "test/defect/td1.png")

    (ds / "dataset_manifest.json").write_text(
        json.dumps(
            {
                "dataset_id": "bot-250-pipeline-fixture",
                "dataset_version": "0.1.0",
                "product_profile": "bot-250",
                "product_family": "bottles_packaging",
                "camera_view": "top_down",
                "licenses": [
                    {
                        "source_name": "synthetic-fixture",
                        "source_url": "https://example.invalid",
                        "license_name": "CC0-1.0",
                        "commercial_use_allowed": True,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    manifests_dir = ai_tmp / "manifests"
    artifact_dir = ai_tmp / "patchcore_artifacts" / "bot-250"
    manifest = build_coreset_memory_bank_from_good_images(
        dataset_dir=ds,
        output_dir=artifact_dir,
        model_id="pc-bot-250",
        model_version="v0.1.0",
        image_size=(128, 128),
        patch_grid=8,
        manifests_dir=manifests_dir,
    )
    registry = MultiProductModelRegistry(manifests_dir=manifests_dir)
    validated_manifest = manifest.model_copy(
        update={
            "validation_metrics": {"image_auroc": 1.0, "calibrated_on": "validation"},
            "calibrated_thresholds": {"anomaly_threshold": 0.45},
            "status": "validated",
        }
    )
    registry.register_manifest(validated_manifest, overwrite=True)
    registry.approve_manifest("pc-bot-250", "v0.1.0")

    monkeypatch.setenv("AUTH_MODE", "jwt")
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "media"))
    monkeypatch.setenv("AI_MODEL_ROOT", str(ai_tmp))
    get_settings.cache_clear()
    reset_storage_backend()

    factory_id, headers = _setup_test_factory(backend_root)
    client = TestClient(create_app())
    storage = get_storage_backend()

    try:
        # Product A: BOT-250 (bottles_packaging, top_down, calibrated, product-level quality rule override)
        prod_a_resp = client.post(
            "/api/v1/products",
            headers=headers,
            json={
                "product_code": "BOT-250",
                "name": "250ml Bottle",
                "category": "bottles_packaging",
                "inspection_criteria": {
                    "product_family": "bottles_packaging",
                    "product_profile": "bot-250",
                    "camera_view": "top_down",
                    "camera_calibration": {"calibrated": True, "mm_per_px": 0.1},
                    "quality_rules": {"pass_min_score": 95.0, "manual_review_min_score": 70.0},
                },
            },
        )
        assert prod_a_resp.status_code == 201
        prod_a_id = prod_a_resp.json()["data"]["product_id"]

        # Product B: PCB-900 (electronic_pcbs) — must NEVER reuse BOT-250's PatchCore bank!
        prod_b_resp = client.post(
            "/api/v1/products",
            headers=headers,
            json={
                "product_code": "PCB-900",
                "name": "Control PCB",
                "category": "electronic_pcbs",
                "inspection_criteria": {"camera_view": "top_down"},
            },
        )
        assert prod_b_resp.status_code == 201
        prod_b_id = prod_b_resp.json()["data"]["product_id"]

        # Upload normal reference image to Product A -> check reference-images bucket metadata
        ref_buf = io.BytesIO()
        Image.fromarray(val_g).save(ref_buf, format="PNG")
        ref_resp = client.post(
            f"/api/v1/products/{prod_a_id}/reference-images",
            headers=headers,
            files=[("images", ("normal.png", ref_buf.getvalue(), "image/png"))],
        )
        assert ref_resp.status_code == 201

        # Explicitly mark Product A profile ready for PatchCore test runtime (separate from upload).
        with Session(get_engine()) as session:
            prod_a_row = session.scalar(select(Product).where(Product.id == uuid.UUID(prod_a_id)))
            assert prod_a_row is not None
            assert prod_a_row.reference_images[0].storage_bucket == BUCKET_REFERENCE_IMAGES
            assert prod_a_row.reference_images[0].storage_provider == "local"
            prod_a_row.reference_profile_status = ReferenceProfileStatus.READY
            session.commit()

        # Submit defective test bottle image -> real PatchCore NPZ executes, generates heatmap, persists metadata
        def_buf = io.BytesIO()
        Image.fromarray(test_d).save(def_buf, format="PNG")
        insp_a = client.post(
            "/api/v1/inspections",
            headers=headers,
            data={"product_id": prod_a_id},
            files={"image": ("bottle_defect.png", def_buf.getvalue(), "image/png")},
        )
        assert insp_a.status_code == 202
        insp_a_id = insp_a.json()["data"]["inspection_id"]
        det_a = client.get(f"/api/v1/inspections/{insp_a_id}", headers=headers).json()["data"]
        assert det_a["status"] == "completed"
        assert det_a["decision"] == "MANUAL_REVIEW"
        assert det_a["quality_rule_version"].endswith("+product")
        assert det_a["model_summary"]["models"]["unknown_anomaly"]["inference_status"] == "success"
        assert det_a["model_summary"]["models"]["unknown_anomaly"]["model_version"] == "v0.1.0"
        assert det_a["model_summary"]["models"]["known_defect"]["inference_status"] == "unavailable"
        assert len(det_a["defects"]) == 1
        assert det_a["defects"][0]["affected_area_mm2"] is not None
        assert det_a["defects"][0]["heatmap_url"] is not None
        assert client.get(det_a["defects"][0]["heatmap_url"]).status_code == 200

        # Submit Product B inspection -> strictly MUST NOT load BOT-250 PatchCore bank!
        insp_b = client.post(
            "/api/v1/inspections",
            headers=headers,
            data={"product_id": prod_b_id},
            files={"image": ("pcb.png", def_buf.getvalue(), "image/png")},
        )
        assert insp_b.status_code == 202
        det_b = client.get(
            f"/api/v1/inspections/{insp_b.json()['data']['inspection_id']}", headers=headers
        ).json()["data"]
        assert det_b["decision"] == "MANUAL_REVIEW"
        assert det_b["model_summary"]["models"]["unknown_anomaly"]["inference_status"] == "unavailable"

        # Review Product A inspection + check GET /api/v1/feedback-dataset + report bucket metadata
        rev = client.post(
            f"/api/v1/inspections/{insp_a_id}/review",
            headers=headers,
            json={"action": "accept_with_reason", "reason": "Confirmed anomaly on bottle test fixture"},
        )
        assert rev.status_code == 200

        fb_list = client.get("/api/v1/feedback-dataset", headers=headers)
        assert fb_list.status_code == 200
        assert fb_list.json()["meta"]["pagination"]["total"] == 1
        assert fb_list.json()["data"][0]["included_in_training"] is False

        rep_resp = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"report_type": "inspection", "inspection_id": insp_a_id},
        )
        assert rep_resp.status_code == 202
        rep_id = rep_resp.json()["data"]["report_id"]
        rep_out = client.get(f"/api/v1/reports/{rep_id}", headers=headers).json()["data"]
        assert rep_out["status"] == "completed"
        assert rep_out["download_url"] is not None

        with Session(get_engine()) as session:
            insp_db = session.scalar(select(Inspection).where(Inspection.id == uuid.UUID(insp_a_id)))
            assert insp_db is not None
            assert insp_db.storage_provider == "local"
            assert insp_db.storage_bucket == BUCKET_INSPECTION_IMAGES
            assert insp_db.image_metadata["bucket"] == BUCKET_INSPECTION_IMAGES
            assert insp_db.image_metadata["sha256"]
            assert insp_db.defects[0].artifact_metadata["heatmap"]["bucket"] == BUCKET_INSPECTION_EVIDENCE
            rep_db = session.scalar(select(Report).where(Report.id == uuid.UUID(rep_id)))
            assert rep_db is not None
            assert rep_db.storage_bucket == BUCKET_INSPECTION_REPORTS
            assert rep_db.report_metadata["file_type"] == "inspection_report"
    finally:
        _cleanup_factory(factory_id, storage)
