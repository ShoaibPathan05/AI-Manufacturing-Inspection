"""Comprehensive PostgreSQL-backed API and End-to-End lifecycle integration tests."""

from __future__ import annotations

import io
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import jwt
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
from app.integrations.ai_model.contracts import (
    KnownDefectCandidate,
    KnownDefectRunResult,
    NormalizedBBox,
    UnknownAnomalyCandidate,
    UnknownAnomalyRunResult,
)
from app.integrations.ai_model.orchestrator import (
    InferenceOrchestrator,
    set_inference_orchestrator,
)
from app.main import create_app
from app.models.batch import Batch
from app.models.enums import Decision, DefectSource, InspectionSource, InspectionStatus, Severity
from app.models.factory import Factory, User
from app.models.inspection import Defect, Inspection
from app.models.line_machine import Machine, ProductionLine, SensorReading
from app.models.product import Product
from app.models.quality_rule import QualityRuleVersion
from app.models.report import Report
from app.services.storage import get_storage_backend, reset_storage_backend


def _png_bytes(size: tuple[int, int] = (48, 36), color=(15, 110, 180)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color=color).save(buf, format="PNG")
    return buf.getvalue()


def _setup_test_factory(backend_root: Path) -> tuple[uuid.UUID, uuid.UUID, dict[str, str]]:
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")
    settings = get_settings()
    db_name = (make_url(settings.effective_database_url).database or "").lower()
    if "test" not in db_name:
        pytest.fail("Refusing E2E PostgreSQL test against non-test database.")

    cfg = Config(str(backend_root / "alembic.ini"), stdout=io.StringIO())
    cfg.set_main_option("script_location", str(backend_root / "migrations"))
    command.upgrade(cfg, "head")

    factory_id = uuid.uuid4()
    user_id = uuid.uuid4()
    with Session(get_engine()) as session:
        session.add(Factory(id=factory_id, name=f"Test Plant {factory_id.hex[:6]}", settings={}))
        session.add(
            User(
                id=user_id,
                factory_id=factory_id,
                name="Shoaib Admin",
                email=f"shoaib-{user_id.hex[:6]}@test.local",
                role="admin",
            )
        )
        session.commit()

    token = jwt.encode(
        {
            "sub": str(user_id),
            "factory_id": str(factory_id),
            "role": "admin",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=60),
        },
        settings.SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    return factory_id, user_id, {"Authorization": f"Bearer {token}"}


def _teardown_factory(factory_id: uuid.UUID) -> None:
    with Session(get_engine()) as session:
        session.execute(delete(Report).where(Report.factory_id == factory_id))
        session.execute(delete(Inspection).where(Inspection.factory_id == factory_id))
        session.execute(delete(Batch).where(Batch.factory_id == factory_id))
        session.execute(delete(ProductionLine).where(ProductionLine.factory_id == factory_id))
        session.execute(delete(Product).where(Product.factory_id == factory_id))
        session.execute(delete(QualityRuleVersion).where(QualityRuleVersion.factory_id == factory_id))
        session.execute(delete(User).where(User.factory_id == factory_id))
        session.execute(delete(Factory).where(Factory.id == factory_id))
        session.commit()


@pytest.mark.postgres
def test_empty_factory_dashboard_analytics_prediction_and_demo_mode(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, backend_root: Path
) -> None:
    monkeypatch.setenv("AUTH_MODE", "jwt")
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "media"))
    get_settings.cache_clear()
    reset_storage_backend()

    factory_id, _, headers = _setup_test_factory(backend_root)
    client = TestClient(create_app())

    try:
        dash = client.get("/api/v1/dashboard/overview", headers=headers)
        assert dash.status_code == 200
        d = dash.json()["data"]
        assert d["kpis"] == {
            "total_inspections": 0,
            "pass_count": 0,
            "fail_count": 0,
            "manual_review_count": 0,
            "pass_rate": 0.0,
            "fail_rate": 0.0,
            "defect_rate": 0.0,
            "average_quality_score": None,
        }
        assert d["recent_inspections"] == []
        assert d["defect_distribution"] == []
        assert d["batch_trend"] == []
        assert d["line_camera_summary"] == {"active_lines": 0, "active_cameras": 0, "lines": []}

        analytics = client.get("/api/v1/analytics/defects", headers=headers)
        assert analytics.status_code == 200
        a = analytics.json()["data"]
        assert a["summary"] == {"total_inspections": 0, "total_defects": 0, "defect_rate": 0.0}
        assert a["defect_trend"] == []
        assert a["pass_fail_trend"] == []
        assert a["common_categories"] == []
        assert a["severity_distribution"] == {"low": 0, "medium": 0, "high": 0, "critical": 0}

        pred = client.get("/api/v1/analytics/predictive-quality", headers=headers)
        assert pred.status_code == 200
        p = pred.json()["data"]
        assert p["status"] == "insufficient_data"
        assert p["predicted_defect_rate"] is None
        assert p["sample_count"] == 0
    finally:
        _teardown_factory(factory_id)


@pytest.mark.postgres
def test_demo_auth_mode_allows_mvp_workflow_without_login(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, backend_root: Path
) -> None:
    """Verify OQ-01 AUTH_MODE=demo resolves seeded factory context with no /api/v1/auth/* routes."""
    monkeypatch.setenv("AUTH_MODE", "demo")
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "demo_media"))
    get_settings.cache_clear()
    reset_storage_backend()

    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")
    cfg = Config(str(backend_root / "alembic.ini"), stdout=io.StringIO())
    cfg.set_main_option("script_location", str(backend_root / "migrations"))
    command.upgrade(cfg, "head")

    client = TestClient(create_app())
    # No /api/v1/auth routes invented
    assert client.post("/api/v1/auth/login", json={}).status_code == 404

    code = f"DEMO-E2E-{uuid.uuid4().hex[:6]}"
    created_id: str | None = None
    try:
        prod_resp = client.post(
            "/api/v1/products",
            json={"product_code": code, "name": "Demo Mode Part"},
        )
        assert prod_resp.status_code == 201
        created_id = prod_resp.json()["data"]["product_id"]
        assert client.get(f"/api/v1/products/{created_id}").status_code == 200
        assert client.get("/api/v1/dashboard/overview").status_code == 200
    finally:
        if created_id is not None:
            client.delete(f"/api/v1/products/{created_id}")


@pytest.mark.postgres
def test_full_end_to_end_inspection_lifecycle_with_test_doubles_and_reports(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, backend_root: Path
) -> None:
    """Exercise complete lifecycle:
    Product -> Reference Images (atomic rollback + valid 201) -> Batch ->
    Quality Rules PATCH -> Unavailable-AI Honest Inspection -> Test-Double Dual-Model Inspection ->
    Human Review (immutable AI) -> Root Cause (telemetry & insufficient_data) ->
    Predictive Quality -> Dashboard & Analytics -> ReportLab PDF Report & Signed Download.
    """
    monkeypatch.setenv("AUTH_MODE", "jwt")
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "media"))
    get_settings.cache_clear()
    reset_storage_backend()

    factory_id, _, headers = _setup_test_factory(backend_root)
    client = TestClient(create_app())
    storage = get_storage_backend()
    img_bytes = _png_bytes((64, 48))

    try:
        # 1. Product CRUD + Conflict (409) + Safe Delete
        temp_prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={"product_code": "TEMP-DEL", "name": "Temporary Product"},
        )
        assert temp_prod.status_code == 201
        temp_id = temp_prod.json()["data"]["product_id"]
        del_resp = client.delete(f"/api/v1/products/{temp_id}", headers=headers)
        assert del_resp.status_code == 200
        assert del_resp.json()["data"]["deleted"] is True

        create_prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={
                "product_code": "PLATE-100",
                "name": "Steel Inspection Plate",
                "category": "sheet_metal",
                "inspection_criteria": {"surface_spec": "ISO-clean"},
            },
        )
        assert create_prod.status_code == 201
        prod_data = create_prod.json()["data"]
        product_id = prod_data["product_id"]
        assert prod_data["reference_profile_status"] == "not_ready"

        dup_prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={"product_code": "PLATE-100", "name": "Duplicate"},
        )
        assert dup_prod.status_code == 409

        patch_prod = client.patch(
            f"/api/v1/products/{product_id}",
            headers=headers,
            json={"description": "Updated steel plate specification"},
        )
        assert patch_prod.status_code == 200
        assert patch_prod.json()["data"]["description"] == "Updated steel plate specification"

        # 2. REF-01 Atomic validation failure & DB failure rollback cleanup
        bad_multi = client.post(
            f"/api/v1/products/{product_id}/reference-images",
            headers=headers,
            files=[
                ("images", ("good.png", img_bytes, "image/png")),
                ("images", ("bad.png", b"not-a-png", "image/png")),
            ],
        )
        assert bad_multi.status_code == 400
        detail_after_fail = client.get(f"/api/v1/products/{product_id}", headers=headers)
        assert detail_after_fail.json()["data"]["reference_image_count"] == 0

        # Simulate DB failure on reference image commit -> uploaded files must be cleaned up!
        with patch("app.repositories.product_repo.add_reference_images", side_effect=RuntimeError("db fail")):
            with pytest.raises(RuntimeError):
                client.post(
                    f"/api/v1/products/{product_id}/reference-images",
                    headers=headers,
                    files=[("images", ("ref1.png", img_bytes, "image/png"))],
                )
        media_files_after_rollback = [p for p in (tmp_path / "media").rglob("*") if p.is_file()]
        assert media_files_after_rollback == []

        # Real multi-file REF-01 upload
        ref_ok = client.post(
            f"/api/v1/products/{product_id}/reference-images",
            headers=headers,
            data={"image_type": "normal"},
            files=[
                ("images", ("ref_a.png", img_bytes, "image/png")),
                ("images", ("ref_b.png", img_bytes, "image/png")),
            ],
        )
        assert ref_ok.status_code == 201
        ref_data = ref_ok.json()["data"]
        assert ref_data["uploaded_count"] == 2
        assert ref_data["reference_profile_status"] == "not_ready"
        assert client.get(ref_data["images"][0]["image_url"]).status_code == 200

        # 3. Create ProductionLine, Machine & Batches (OQ-02 & OQ-03)
        with Session(get_engine()) as session:
            line = ProductionLine(factory_id=factory_id, name="Line North", code="LN-01", active=True)
            session.add(line)
            session.flush()
            machine = Machine(
                production_line_id=line.id,
                name="Stamping Press 1",
                machine_code="SP-01",
                machine_type="press",
                active=True,
            )
            session.add(machine)
            session.commit()
            line_id = line.id
            machine_id = machine.id

        batch_resp = client.post(
            "/api/v1/batches",
            headers=headers,
            json={
                "product_id": product_id,
                "batch_code": "BATCH-2026-01",
                "production_line_id": str(line_id),
                "planned_quantity": 50,
            },
        )
        assert batch_resp.status_code == 201
        batch_id = batch_resp.json()["data"]["batch_id"]
        assert client.get(f"/api/v1/batches/{batch_id}", headers=headers).status_code == 404
        assert client.get("/api/v1/batches", headers=headers).json()["meta"]["pagination"]["total"] == 1

        # Deleting product referenced by batch must return 409 CONFLICT
        assert client.delete(f"/api/v1/products/{product_id}", headers=headers).status_code == 409

        # 4. Quality Rules GET + PATCH v2 (OQ-07)
        rules_get = client.get("/api/v1/settings/quality-rules", headers=headers)
        assert rules_get.status_code == 200
        assert rules_get.json()["data"]["rules"]["pass_min_score"] == 90.0

        rules_patch = client.patch(
            "/api/v1/settings/quality-rules",
            headers=headers,
            json={"rules": {"pass_min_score": 92.0, "manual_review_min_score": 70.0}},
        )
        assert rules_patch.status_code == 200
        assert rules_patch.json()["data"]["version"] == "v2"
        assert rules_patch.json()["data"]["rules"]["pass_min_score"] == 92.0

        # 5. Unsupported ip_camera source & unavailable-AI inspection (no fake detections)
        ip_err = client.post(
            "/api/v1/inspections",
            headers=headers,
            data={"product_id": product_id, "source": "ip_camera"},
            files={"image": ("frame.png", img_bytes, "image/png")},
        )
        assert ip_err.status_code == 400
        assert ip_err.json()["error"]["code"] == "UNSUPPORTED_CAMERA_SOURCE"

        unavail_insp = client.post(
            "/api/v1/inspections",
            headers=headers,
            data={"product_id": product_id, "batch_id": batch_id, "source": "upload"},
            files={"image": ("unit0.png", img_bytes, "image/png")},
        )
        assert unavail_insp.status_code == 202
        unavail_id = unavail_insp.json()["data"]["inspection_id"]
        unavail_detail = client.get(f"/api/v1/inspections/{unavail_id}", headers=headers).json()["data"]
        assert unavail_detail["status"] == "completed"
        assert unavail_detail["decision"] == "MANUAL_REVIEW"
        assert unavail_detail["defects"] == []
        assert unavail_detail["model_summary"]["inference_status"] == "unavailable"

        # Root cause with no telemetry/enough history -> insufficient_data
        rc_empty = client.get(f"/api/v1/inspections/{unavail_id}/root-cause", headers=headers)
        assert rc_empty.status_code == 200
        assert rc_empty.json()["data"]["status"] == "insufficient_data"

        # 6. Dual-model inspection using explicit test doubles
        heatmap_png = _png_bytes((16, 16), color=(220, 40, 40))

        class _TestKnownDetector:
            def predict(self, image, *, product_id, confidence_threshold):
                return KnownDefectRunResult(
                    model_name="YOLOv8",
                    model_version="yolo-e2e-double",
                    inference_status="success",
                    detections=[
                        KnownDefectCandidate(
                            defect_type="scratch",
                            confidence=0.88,
                            # Small 1% area scratch -> MEDIUM (-15 penalty)
                            bbox=NormalizedBBox(x=0.1, y=0.1, width=0.1, height=0.1),
                        )
                    ],
                    duration_ms=11.0,
                )

        class _TestAnomalyDetector:
            def predict(self, image, *, product_id, reference_profile_status, anomaly_threshold):
                return UnknownAnomalyRunResult(
                    model_name="PatchCore",
                    model_version="pc-e2e-double",
                    inference_status="success",
                    anomalies=[
                        UnknownAnomalyCandidate(
                            anomaly_score=0.76,
                            # 4% anomaly area + score 0.76 -> MEDIUM (-15 penalty; unresolved anomaly => MANUAL_REVIEW)
                            bbox=NormalizedBBox(x=0.6, y=0.6, width=0.2, height=0.2),
                            heatmap_bytes=heatmap_png,
                        )
                    ],
                    duration_ms=19.5,
                )

        set_inference_orchestrator(
            InferenceOrchestrator(
                known_detector=_TestKnownDetector(),
                anomaly_detector=_TestAnomalyDetector(),
            )
        )

        dual_insp = client.post(
            "/api/v1/inspections",
            headers=headers,
            data={
                "product_id": product_id,
                "batch_id": batch_id,
                "production_line_id": str(line_id),
                "serial_number": "SN-0099",
                "source": "webcam",
            },
            files={"image": ("unit1.png", img_bytes, "image/png")},
        )
        assert dual_insp.status_code == 202
        insp_id = dual_insp.json()["data"]["inspection_id"]
        detail_resp = client.get(f"/api/v1/inspections/{insp_id}", headers=headers)
        assert detail_resp.status_code == 200
        detail = detail_resp.json()["data"]
        assert detail["status"] == "completed"
        assert detail["quality_rule_version"] == "v2"
        assert detail["quality_score"] == 70.0
        assert detail["decision"] == "MANUAL_REVIEW"
        assert len(detail["defects"]) == 2
        known_d = next(d for d in detail["defects"] if d["source"] == "known_model")
        anom_d = next(d for d in detail["defects"] if d["source"] == "anomaly_model")
        assert known_d["confidence"] == pytest.approx(0.88)
        assert known_d["anomaly_score"] is None
        assert known_d["affected_area_mm2"] is None
        assert anom_d["defect_type"] == "Unknown anomaly"
        assert anom_d["confidence"] is None
        assert anom_d["anomaly_score"] == pytest.approx(0.76)
        assert anom_d["heatmap_url"] is not None
        assert client.get(anom_d["heatmap_url"]).status_code == 200
        assert detail["model_summary"]["inference_status"] == "success"
        assert detail["model_summary"]["models"]["known_defect"]["model_version"] == "yolo-e2e-double"
        assert detail["model_summary"]["models"]["unknown_anomaly"]["model_version"] == "pc-e2e-double"

        # List inspections filter check
        hist = client.get(
            "/api/v1/inspections",
            params={"defect_type": "scratch", "serial_number": "SN-0099"},
            headers=headers,
        )
        assert hist.status_code == 200
        assert hist.json()["meta"]["pagination"]["total"] == 1

        # 7. Human review (preserving raw AI defects & creating FeedbackDatasetItem)
        rev_resp = client.post(
            f"/api/v1/inspections/{insp_id}/review",
            headers=headers,
            json={
                "action": "correct_defect_type",
                "defect_id": anom_d["defect_id"],
                "corrected_defect_type": "oil_stain",
                "reason": "Verified visually as machining oil stain",
            },
        )
        assert rev_resp.status_code == 200
        rev_data = rev_resp.json()["data"]
        assert rev_data["previous_defect_type"] == "Unknown anomaly"
        assert rev_data["corrected_defect_type"] == "oil_stain"
        assert rev_data["review_state"] == "corrected"
        assert rev_data["included_in_training"] is False

        # Raw AI defect row stays immutable!
        recheck = client.get(f"/api/v1/inspections/{insp_id}", headers=headers).json()["data"]
        assert recheck["review_state"] == "corrected"
        raw_anom = next(d for d in recheck["defects"] if d["defect_id"] == anom_d["defect_id"])
        assert raw_anom["defect_type"] == "Unknown anomaly"

        rev_list = client.get(f"/api/v1/inspections/{insp_id}/reviews", headers=headers)
        assert rev_list.status_code == 200
        assert len(rev_list.json()["data"]) == 1

        # 8. Seed telemetry & multi-day history for Root Cause & Predictive Quality
        now = datetime.now(timezone.utc)
        with Session(get_engine()) as session:
            # 4 baseline temperature readings (~70C) + 2 recent elevated readings (~96C)
            for idx, val in enumerate([70.0, 71.0, 69.5, 70.5]):
                session.add(
                    SensorReading(
                        machine_id=machine_id,
                        metric_name="spindle_temp",
                        numeric_value=val,
                        unit="C",
                        recorded_at=now - timedelta(days=2, hours=idx),
                    )
                )
            for idx, val in enumerate([95.0, 97.0]):
                session.add(
                    SensorReading(
                        machine_id=machine_id,
                        metric_name="spindle_temp",
                        numeric_value=val,
                        unit="C",
                        recorded_at=now - timedelta(minutes=20 + idx),
                    )
                )

            # Add 10 completed inspections spanning 4 days for predictive quality
            for day_offset in range(1, 5):
                for unit in range(3):
                    insp_row = Inspection(
                        factory_id=factory_id,
                        product_id=uuid.UUID(product_id),
                        batch_id=uuid.UUID(batch_id),
                        production_line_id=line_id,
                        image_storage_key=recheck["image_url"].split("?", 1)[0].replace("/api/v1/storage/", ""),
                        source=InspectionSource.UPLOAD,
                        status=InspectionStatus.COMPLETED,
                        decision=Decision.FAIL if unit == 0 else Decision.PASS,
                        quality_score=65.0 if unit == 0 else 96.0,
                        quality_rule_version="v2",
                        created_at=now - timedelta(days=day_offset, hours=unit),
                        completed_at=now - timedelta(days=day_offset, hours=unit),
                    )
                    session.add(insp_row)
                    session.flush()
                    if unit == 0:
                        session.add(
                            Defect(
                                inspection_id=insp_row.id,
                                defect_type="dent",
                                source=DefectSource.KNOWN_MODEL,
                                severity=Severity.HIGH,
                                confidence=0.81,
                            )
                        )
            session.commit()

        rc_avail = client.get(f"/api/v1/inspections/{insp_id}/root-cause", headers=headers)
        assert rc_avail.status_code == 200
        rc_data = rc_avail.json()["data"]
        assert rc_data["status"] == "available"
        assert any(f["factor_type"] == "machine_sensor" for f in rc_data["possible_contributing_factors"])

        pred_avail = client.get("/api/v1/analytics/predictive-quality", headers=headers)
        assert pred_avail.status_code == 200
        pred_data = pred_avail.json()["data"]
        assert pred_data["status"] == "available"
        assert pred_data["risk_level"] in {"low", "medium", "high"}
        assert 0.0 <= pred_data["predicted_defect_rate"] <= 100.0
        assert pred_data["model_version"] == "rolling-time-baseline-v1"

        # 9. Dashboard Overview & Defect Analytics
        dash_ok = client.get("/api/v1/dashboard/overview", headers=headers).json()["data"]
        assert dash_ok["kpis"]["total_inspections"] >= 14
        assert dash_ok["line_camera_summary"]["active_lines"] == 1
        assert len(dash_ok["defect_distribution"]) >= 2

        analytics_ok = client.get(
            "/api/v1/analytics/defects",
            params={"granularity": "day", "batch_id": batch_id},
            headers=headers,
        ).json()["data"]
        assert analytics_ok["summary"]["total_inspections"] >= 14
        assert len(analytics_ok["defect_trend"]) >= 3
        assert len(analytics_ok["batch_comparisons"]) == 1
        assert len(analytics_ok["line_comparisons"]) == 1

        # 10. PDF Reports (ReportLab) — single inspection + filtered summary
        bad_rep = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"report_type": "inspection", "inspection_id": None},
        )
        assert bad_rep.status_code == 400

        rep_insp = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"report_type": "inspection", "inspection_id": insp_id},
        )
        assert rep_insp.status_code == 202
        rep_id = rep_insp.json()["data"]["report_id"]

        rep_detail = client.get(f"/api/v1/reports/{rep_id}", headers=headers)
        assert rep_detail.status_code == 200
        r_data = rep_detail.json()["data"]
        assert r_data["status"] == "completed"
        assert r_data["download_url"] is not None

        pdf_resp = client.get(r_data["download_url"])
        assert pdf_resp.status_code == 200
        assert pdf_resp.headers["content-type"].startswith("application/pdf")
        assert pdf_resp.content.startswith(b"%PDF-")
        assert len(pdf_resp.content) > 1000

        rep_sum = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"report_type": "summary", "filters": {"batch_id": batch_id}},
        )
        assert rep_sum.status_code == 202
        sum_id = rep_sum.json()["data"]["report_id"]
        sum_detail = client.get(f"/api/v1/reports/{sum_id}", headers=headers).json()["data"]
        assert sum_detail["status"] == "completed"
        sum_pdf = client.get(sum_detail["download_url"])
        assert sum_pdf.status_code == 200
        assert sum_pdf.content.startswith(b"%PDF-")
    finally:
        # Clean test artifacts from storage and test DB
        with Session(get_engine()) as session:
            for item in session.scalars(select(Inspection).where(Inspection.factory_id == factory_id)).all():
                storage.delete(item.image_storage_key)
                for d in item.defects:
                    if d.heatmap_storage_key:
                        storage.delete(d.heatmap_storage_key)
        _teardown_factory(factory_id)
