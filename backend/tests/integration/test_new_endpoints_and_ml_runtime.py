"""Tests for auth, models, datasets, product-family detail, reports list, admin, and ONNX ML runtime."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import check_database_connectivity, get_engine
from app.integrations.ai_model.registry_bridge import ensure_ai_model_importable
from app.main import create_app
from app.models.factory import Factory, User


def test_real_onnx_yolo26s_and_wideresnet_cpu_inference() -> None:
    """Verify actual CPU ONNX Runtime execution for YOLO26s and WideResNet50-2 when artifacts exist."""
    settings = get_settings()
    ensure_ai_model_importable(settings)
    ai_root = settings.AI_MODEL_ROOT.resolve()

    yolo_onnx = ai_root / "weights" / "pretrained" / "yolo26s.onnx"
    wrn_onnx = ai_root / "patchcore_artifacts" / "backbones" / "wideresnet50_2_layer23.onnx"

    if not yolo_onnx.is_file() or not wrn_onnx.is_file():
        pytest.skip("ONNX model artifacts not present on disk.")

    from ai_model.patchcore.backbone_onnx import WideResNetOnnxFeatureExtractor
    from ai_model.yolo.onnx_runner import OnnxYoloDetector

    rgb = np.full((320, 320, 3), 140, dtype=np.uint8)
    yolo_out = OnnxYoloDetector(yolo_onnx, class_mapping={}).predict(
        rgb, confidence_threshold=0.25
    )
    assert isinstance(yolo_out.detections, list)
    assert yolo_out.duration_ms >= 0.0

    feats = WideResNetOnnxFeatureExtractor(wrn_onnx).extract(rgb)
    assert feats.ndim == 2
    assert feats.shape == (784, 384)
    assert feats.dtype == np.float32


@pytest.mark.postgres
def test_new_api_endpoints_and_rbac(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify auth, models, datasets, product-family detail, reports list, and admin RBAC."""
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")

    settings = get_settings()
    if "test" not in (settings.effective_database_url or "").lower():
        pytest.fail("Refusing PostgreSQL test outside test database.")

    factory_id = uuid.uuid4()
    admin_id = uuid.uuid4()
    operator_id = uuid.uuid4()

    with Session(get_engine()) as session:
        session.add(Factory(id=factory_id, name=f"Test Plant {factory_id.hex[:6]}", settings={}))
        session.add(
            User(
                id=admin_id,
                factory_id=factory_id,
                name="Plant Admin",
                email=f"admin-{admin_id.hex[:6]}@test.local",
                role="admin",
            )
        )
        session.add(
            User(
                id=operator_id,
                factory_id=factory_id,
                name="Line Operator",
                email=f"op-{operator_id.hex[:6]}@test.local",
                role="operator",
            )
        )
        session.commit()

    monkeypatch.setenv("AUTH_MODE", "jwt")
    get_settings.cache_clear()
    jwt_settings = get_settings()

    admin_token = jwt.encode(
        {
            "sub": str(admin_id),
            "factory_id": str(factory_id),
            "role": "admin",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        jwt_settings.SECRET_KEY,
        algorithm=jwt_settings.JWT_ALGORITHM,
    )
    op_token = jwt.encode(
        {
            "sub": str(operator_id),
            "factory_id": str(factory_id),
            "role": "operator",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        jwt_settings.SECRET_KEY,
        algorithm=jwt_settings.JWT_ALGORITHM,
    )
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    op_headers = {"Authorization": f"Bearer {op_token}"}

    app = create_app(jwt_settings)
    try:
        with TestClient(app) as client:
            # Auth /me
            me_resp = client.get("/api/v1/auth/me", headers=admin_headers)
            assert me_resp.status_code == 200
            assert me_resp.json()["data"]["role"] == "admin"

            # Dev token issuance
            tok_resp = client.post(
                "/api/v1/auth/token",
                headers=admin_headers,
                json={"email": f"op-{operator_id.hex[:6]}@test.local"},
            )
            assert tok_resp.status_code == 200
            assert tok_resp.json()["data"]["role"] == "operator"

            # Models & readiness
            models_resp = client.get("/api/v1/models", headers=op_headers)
            assert models_resp.status_code == 200
            base_names = {m["model_name"] for m in models_resp.json()["data"]["base_artifacts"]}
            assert "YOLO26s" in base_names
            assert "PatchCore (WideResNet50-2)" in base_names

            ready_resp = client.get("/api/v1/models/readiness", headers=op_headers)
            assert ready_resp.status_code == 200
            assert len(ready_resp.json()["data"]) == 6

            # Datasets
            ds_resp = client.get("/api/v1/datasets", headers=op_headers)
            assert ds_resp.status_code == 200
            ds_keys = {d["dataset_key"] for d in ds_resp.json()["data"]}
            assert {"visa", "btad", "plastic_shampoo_bottle"}.issubset(ds_keys)

            # Product family detail + 404
            fam_resp = client.get("/api/v1/product-families/electronic_pcbs", headers=op_headers)
            assert fam_resp.status_code == 200
            assert fam_resp.json()["data"]["family_id"] == "electronic_pcbs"
            assert client.get("/api/v1/product-families/nonexistent", headers=op_headers).status_code == 404

            # Reports list
            rep_resp = client.get("/api/v1/reports", headers=op_headers)
            assert rep_resp.status_code == 200
            assert rep_resp.json()["data"] == []

            # Admin RBAC: operator denied, admin allowed
            assert client.get("/api/v1/admin/system-health", headers=op_headers).status_code == 403
            assert client.get("/api/v1/admin/users", headers=op_headers).status_code == 403

            health_resp = client.get("/api/v1/admin/system-health", headers=admin_headers)
            assert health_resp.status_code == 200
            assert health_resp.json()["data"]["database_connected"] is True

            users_resp = client.get("/api/v1/admin/users", headers=admin_headers)
            assert users_resp.status_code == 200
            assert len(users_resp.json()["data"]) == 2

            role_resp = client.patch(
                f"/api/v1/admin/users/{operator_id}/role",
                headers=admin_headers,
                json={"role": "inspector"},
            )
            assert role_resp.status_code == 200
            assert role_resp.json()["data"]["role"] == "inspector"
    finally:
        with Session(get_engine()) as session:
            session.execute(delete(User).where(User.factory_id == factory_id))
            session.execute(delete(Factory).where(Factory.id == factory_id))
            session.commit()
