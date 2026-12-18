"""Integration tests for local signed storage (STG-01), JWT auth, RBAC, tenant isolation, and rate limiting."""

from __future__ import annotations

import io
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import delete
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import check_database_connectivity, get_engine
from app.main import create_app
from app.models.batch import Batch
from app.models.factory import Factory, User
from app.models.inspection import Inspection
from app.models.product import Product
from app.models.quality_rule import QualityRuleVersion
from app.models.report import Report
from app.services.storage import get_storage_backend, reset_storage_backend


def _png_bytes(size: tuple[int, int] = (24, 24), color=(20, 80, 160)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color=color).save(buf, format="PNG")
    return buf.getvalue()


def _make_jwt(
    *,
    secret: str,
    user_id: uuid.UUID,
    factory_id: uuid.UUID,
    role: str,
    expired: bool = False,
) -> str:
    delta = timedelta(minutes=-5 if expired else 30)
    payload = {
        "sub": str(user_id),
        "factory_id": str(factory_id),
        "role": role,
        "exp": datetime.now(timezone.utc) + delta,
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def _require_live_test_db(backend_root: Path) -> None:
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")
    db_name = (make_url(get_settings().effective_database_url).database or "").lower()
    if "test" not in db_name:
        pytest.fail("Refusing security/integration tests against non-test database.")
    cfg = Config(str(backend_root / "alembic.ini"), stdout=io.StringIO())
    cfg.set_main_option("script_location", str(backend_root / "migrations"))
    command.upgrade(cfg, "head")


def _cleanup_factory(factory_id: uuid.UUID) -> None:
    with Session(get_engine()) as session:
        session.execute(delete(Report).where(Report.factory_id == factory_id))
        session.execute(delete(Inspection).where(Inspection.factory_id == factory_id))
        session.execute(delete(Batch).where(Batch.factory_id == factory_id))
        session.execute(delete(Product).where(Product.factory_id == factory_id))
        session.execute(delete(QualityRuleVersion).where(QualityRuleVersion.factory_id == factory_id))
        session.execute(delete(User).where(User.factory_id == factory_id))
        session.execute(delete(Factory).where(Factory.id == factory_id))
        session.commit()


def test_local_signed_storage_endpoint_security_and_serving(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "media"))
    get_settings.cache_clear()
    reset_storage_backend()

    app = create_app()
    client = TestClient(app, raise_server_exceptions=False)
    storage = get_storage_backend()

    raw = _png_bytes((32, 32))
    stored = storage.put_bytes("products/demo/sample.png", raw, "image/png")
    signed = storage.get_signed_url(stored.storage_key, expires_in_seconds=120)

    # 1. Valid signed URL streams exact bytes with safe security headers.
    ok_resp = client.get(signed)
    assert ok_resp.status_code == 200
    assert ok_resp.content == raw
    assert ok_resp.headers["content-type"].startswith("image/png")
    assert ok_resp.headers["x-content-type-options"] == "nosniff"
    assert "private" in ok_resp.headers["cache-control"]

    # 2. Tampered signature -> 403 FORBIDDEN.
    base_path, query = signed.split("?", 1)
    params = dict(pair.split("=", 1) for pair in query.split("&"))
    bad_sig = client.get(f"{base_path}?expires={params['expires']}&signature=0000deadbeef")
    assert bad_sig.status_code == 403
    assert bad_sig.json()["error"]["code"] == "FORBIDDEN"

    # 3. Expired signature -> 403 FORBIDDEN.
    expired_ts = int(time.time()) - 10
    expired_sig = storage._compute_signature(stored.storage_key, expired_ts)
    exp_resp = client.get(f"{base_path}?expires={expired_ts}&signature={expired_sig}")
    assert exp_resp.status_code == 403
    assert exp_resp.json()["error"]["code"] == "FORBIDDEN"

    # 4. Path traversal / backslash -> 400 VALIDATION_ERROR, never leaks local path.
    trav_resp = client.get(
        f"/api/v1/storage/products/%2e%2e/secret.png?expires={params['expires']}&signature=abc"
    )
    assert trav_resp.status_code == 400
    assert trav_resp.json()["error"]["code"] == "VALIDATION_ERROR"
    assert str(tmp_path) not in trav_resp.text

    # 5. Nonexistent object with valid signature -> 404 RESOURCE_NOT_FOUND.
    missing_url = storage.get_signed_url("products/demo/does-not-exist.png", expires_in_seconds=60)
    missing_resp = client.get(missing_url)
    assert missing_resp.status_code == 404
    assert missing_resp.json()["error"]["code"] == "RESOURCE_NOT_FOUND"
    assert str(tmp_path) not in missing_resp.text

    # 6. Local route disabled when STORAGE_BACKEND != 'local' -> 404.
    monkeypatch.setenv("STORAGE_BACKEND", "supabase")
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-secret-value")
    get_settings.cache_clear()
    reset_storage_backend()
    supa_app = create_app()
    supa_client = TestClient(supa_app)
    disabled_resp = supa_client.get(signed)
    assert disabled_resp.status_code == 404


@pytest.mark.postgres
def test_jwt_auth_rbac_cross_factory_isolation_and_rate_limits(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, backend_root: Path
) -> None:
    monkeypatch.setenv("AUTH_MODE", "jwt")
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(tmp_path / "media"))
    monkeypatch.setenv("RATE_LIMIT_INSPECTIONS_PER_MINUTE", "2")
    monkeypatch.setenv("RATE_LIMIT_REPORTS_PER_MINUTE", "1")
    get_settings.cache_clear()
    reset_storage_backend()

    _require_live_test_db(backend_root)
    settings = get_settings()

    factory_a = uuid.uuid4()
    factory_b = uuid.uuid4()
    admin_a = uuid.uuid4()
    operator_a = uuid.uuid4()
    admin_b = uuid.uuid4()

    with Session(get_engine()) as session:
        session.add_all(
            [
                Factory(id=factory_a, name="Factory Alpha", settings={}),
                Factory(id=factory_b, name="Factory Beta", settings={}),
                User(
                    id=admin_a,
                    factory_id=factory_a,
                    name="Alpha Admin",
                    email=f"admin-{admin_a.hex[:6]}@a.local",
                    role="admin",
                ),
                User(
                    id=operator_a,
                    factory_id=factory_a,
                    name="Alpha Operator",
                    email=f"op-{operator_a.hex[:6]}@a.local",
                    role="operator",
                ),
                User(
                    id=admin_b,
                    factory_id=factory_b,
                    name="Beta Admin",
                    email=f"admin-{admin_b.hex[:6]}@b.local",
                    role="admin",
                ),
            ]
        )
        session.commit()

    app = create_app()
    client = TestClient(app, raise_server_exceptions=False)

    try:
        # 1. Unauthenticated / expired token -> 401 UNAUTHORIZED
        assert client.get("/api/v1/products").status_code == 401
        expired_tok = _make_jwt(
            secret=settings.SECRET_KEY, user_id=admin_a, factory_id=factory_a, role="admin", expired=True
        )
        assert (
            client.get("/api/v1/products", headers={"Authorization": f"Bearer {expired_tok}"}).status_code
            == 401
        )

        tok_admin_a = _make_jwt(
            secret=settings.SECRET_KEY, user_id=admin_a, factory_id=factory_a, role="admin"
        )
        tok_op_a = _make_jwt(
            secret=settings.SECRET_KEY, user_id=operator_a, factory_id=factory_a, role="operator"
        )
        tok_admin_b = _make_jwt(
            secret=settings.SECRET_KEY, user_id=admin_b, factory_id=factory_b, role="admin"
        )

        # 2. Operator role cannot create products or update quality rules -> 403 FORBIDDEN
        op_prod = client.post(
            "/api/v1/products",
            headers={"Authorization": f"Bearer {tok_op_a}"},
            json={"product_code": f"P-{uuid.uuid4().hex[:6]}", "name": "Plate"},
        )
        assert op_prod.status_code == 403
        assert op_prod.json()["error"]["code"] == "FORBIDDEN"

        op_rules = client.patch(
            "/api/v1/settings/quality-rules",
            headers={"Authorization": f"Bearer {tok_op_a}"},
            json={"rules": {"pass_min_score": 88.0}},
        )
        assert op_rules.status_code == 403

        # 3. Admin A creates product; Admin B (cross-factory) gets 404 & empty lists
        create_prod = client.post(
            "/api/v1/products",
            headers={"Authorization": f"Bearer {tok_admin_a}"},
            json={"product_code": f"ISO-{uuid.uuid4().hex[:6]}", "name": "Scoped Part"},
        )
        assert create_prod.status_code == 201
        product_id = create_prod.json()["data"]["product_id"]

        cross_detail = client.get(
            f"/api/v1/products/{product_id}",
            headers={"Authorization": f"Bearer {tok_admin_b}"},
        )
        assert cross_detail.status_code == 404
        cross_list = client.get(
            "/api/v1/products",
            headers={"Authorization": f"Bearer {tok_admin_b}"},
        )
        assert cross_list.status_code == 200
        assert cross_list.json()["data"] == []

        # SQL-injection-like filter stays parameterized and safe
        sqli_resp = client.get(
            "/api/v1/products",
            params={"search": "'; DROP TABLE products; --"},
            headers={"Authorization": f"Bearer {tok_admin_a}"},
        )
        assert sqli_resp.status_code == 200
        assert sqli_resp.json()["data"] == []

        # 4. Rate limits: max 2 inspections/min and 1 report/min
        png = _png_bytes((24, 24))
        for _ in range(2):
            resp = client.post(
                "/api/v1/inspections",
                headers={"Authorization": f"Bearer {tok_admin_a}"},
                data={"product_id": product_id},
                files={"image": ("part.png", png, "image/png")},
            )
            assert resp.status_code == 202
        limited_insp = client.post(
            "/api/v1/inspections",
            headers={"Authorization": f"Bearer {tok_admin_a}"},
            data={"product_id": product_id},
            files={"image": ("part.png", png, "image/png")},
        )
        assert limited_insp.status_code == 429
        assert limited_insp.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"

        rep_ok = client.post(
            "/api/v1/reports",
            headers={"Authorization": f"Bearer {tok_admin_a}"},
            json={"report_type": "summary", "filters": {}},
        )
        assert rep_ok.status_code == 202
        rep_limited = client.post(
            "/api/v1/reports",
            headers={"Authorization": f"Bearer {tok_admin_a}"},
            json={"report_type": "summary", "filters": {}},
        )
        assert rep_limited.status_code == 429
    finally:
        _cleanup_factory(factory_a)
        _cleanup_factory(factory_b)
