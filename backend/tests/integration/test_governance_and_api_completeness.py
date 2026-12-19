"""Tests for auth lifecycle, RBAC, admin governance, model/dataset registries, and report metadata."""

from __future__ import annotations

import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import check_database_connectivity, get_engine
from app.main import create_app
from app.models.factory import Factory, User
from app.models.governance import AuditLog
from app.models.report import Report
from app.services.governance import clear_hash_cache


def _require_test_db() -> None:
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")
    settings = get_settings()
    if "test" not in (settings.effective_database_url or "").lower():
        pytest.fail("Refusing PostgreSQL test outside test database.")


def test_demo_mode_password_auth_routes_return_404(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """OQ-01 preserved: password auth routes stay absent (404) in AUTH_MODE='demo'."""
    monkeypatch.setenv("AUTH_MODE", "demo")
    get_settings.cache_clear()
    app = create_app(get_settings())
    with TestClient(app) as client:
        assert client.post("/api/v1/auth/login", json={}).status_code == 404
        assert client.post("/api/v1/auth/register", json={}).status_code == 404
        assert client.post("/api/v1/auth/logout").status_code == 404
        assert client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@example.local", "password": "irrelevant"},
        ).status_code == 404


@pytest.mark.postgres
def test_auth_register_login_logout_and_rbac_roles(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("AUTH_MODE", "jwt")
    get_settings.cache_clear()
    _require_test_db()
    clear_hash_cache()

    email = f"admin-{uuid.uuid4().hex[:8]}@test.local"
    password = "StrongPass123!"
    factory_ids: list[uuid.UUID] = []

    app = create_app(get_settings())
    with TestClient(app) as client:
        # Registration creates factory + admin and issues a usable JWT.
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "name": "Plant Admin",
                "email": email,
                "password": password,
                "factory_name": "Pytest Factory",
            },
        )
        assert reg.status_code == 201, reg.text
        reg_data = reg.json()["data"]
        assert reg_data["role"] == "admin"
        assert reg_data["email"] == email
        token = reg_data["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        factory_ids.append(uuid.UUID(reg_data["factory_id"]))

        me = client.get("/api/v1/auth/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["data"]["role"] == "admin"
        assert "users:manage" in me.json()["data"]["permissions"]

        # Duplicate email registration rejected.
        dup = client.post(
            "/api/v1/auth/register",
            json={"name": "Dup", "email": email, "password": password},
        )
        assert dup.status_code == 409

        # Wrong password rejected, correct password issues token.
        bad_login = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "WrongPass123!"},
        )
        assert bad_login.status_code == 401

        login = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": password},
        )
        assert login.status_code == 200
        fresh_token = login.json()["data"]["access_token"]
        fresh_headers = {"Authorization": f"Bearer {fresh_token}"}

        roles = client.get("/api/v1/auth/roles", headers=fresh_headers)
        assert roles.status_code == 200
        role_names = {item["role"] for item in roles.json()["data"]["roles"]}
        assert role_names == {"admin", "supervisor", "operator", "inspector"}
        assert roles.json()["data"]["current_permissions"]

        # Logout revokes presented JWT (jti deny-list).
        logout = client.post("/api/v1/auth/logout", headers=fresh_headers)
        assert logout.status_code == 200
        assert logout.json()["data"] == {"logged_out": True, "token_revoked": True}
        revoked_me = client.get("/api/v1/auth/me", headers=fresh_headers)
        assert revoked_me.status_code == 401
        assert client.get("/api/v1/auth/me", headers=headers).status_code == 200

        # Unauthenticated access remains 401 in JWT mode.
        assert client.get("/api/v1/auth/me").status_code == 401
    try:
        with Session(get_engine()) as session:
            session.execute(delete(AuditLog).where(AuditLog.factory_id.in_(factory_ids)))
            session.execute(delete(User).where(User.factory_id.in_(factory_ids)))
            session.execute(delete(Factory).where(Factory.id.in_(factory_ids)))
            session.commit()
    except Exception:
        pass


@pytest.mark.postgres
def test_admin_users_audit_config_and_model_availability(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("AUTH_MODE", "jwt")
    get_settings.cache_clear()
    _require_test_db()
    clear_hash_cache()

    admin_email = f"gov-admin-{uuid.uuid4().hex[:8]}@test.local"
    operator_email = f"gov-op-{uuid.uuid4().hex[:8]}@test.local"
    password = "StrongPass123!"
    created_factory_id: uuid.UUID | None = None

    app = create_app(get_settings())
    try:
        with TestClient(app) as client:
            reg = client.post(
                "/api/v1/auth/register",
                json={"name": "Gov Admin", "email": admin_email, "password": password},
            )
            assert reg.status_code == 201, reg.text
            admin_data = reg.json()["data"]
            created_factory_id = uuid.UUID(admin_data["factory_id"])
            admin_headers = {"Authorization": f"Bearer {admin_data['access_token']}"}

            created = client.post(
                "/api/v1/admin/users",
                headers=admin_headers,
                json={
                    "name": "Line Operator",
                    "email": operator_email,
                    "password": password,
                    "role": "operator",
                },
            )
            assert created.status_code == 201, created.text
            operator_id = created.json()["data"]["user_id"]
            assert created.json()["data"]["role"] == "operator"

            # Duplicate email in the same factory rejected.
            dup = client.post(
                "/api/v1/admin/users",
                headers=admin_headers,
                json={
                    "name": "Dup User",
                    "email": operator_email,
                    "password": password,
                    "role": "operator",
                },
            )
            assert dup.status_code == 409

            patched = client.patch(
                f"/api/v1/admin/users/{operator_id}",
                headers=admin_headers,
                json={"name": "Updated Operator", "role": "supervisor", "active": True},
            )
            assert patched.status_code == 200
            assert patched.json()["data"]["name"] == "Updated Operator"
            assert patched.json()["data"]["role"] == "supervisor"

            role_patch = client.patch(
                f"/api/v1/admin/users/{operator_id}/role",
                headers=admin_headers,
                json={"role": "operator"},
            )
            assert role_patch.status_code == 200
            assert role_patch.json()["data"]["role"] == "operator"

            users = client.get("/api/v1/admin/users", headers=admin_headers)
            assert users.status_code == 200
            assert {u["email"] for u in users.json()["data"]} == {
                admin_email,
                operator_email,
            }

            # Audit trail includes user/auth mutations.
            logs = client.get("/api/v1/admin/audit-logs?page=1&page_size=50", headers=admin_headers)
            assert logs.status_code == 200
            actions = {item["action"] for item in logs.json()["data"]}
            assert {"auth.register", "user.create", "user.update", "user.role_update"}.issubset(
                actions
            )
            assert logs.json()["meta"]["pagination"]["total"] >= len(logs.json()["data"])
            assert "password" not in logs.text.lower().replace("password_updated", "")

            # Non-secret admin config.
            cfg_resp = client.get("/api/v1/admin/config", headers=admin_headers)
            assert cfg_resp.status_code == 200
            assert cfg_resp.json()["data"]["secrets_exposed"] is False
            effective = cfg_resp.json()["data"]["effective"]
            assert effective["auth_mode"] == "jwt"
            assert effective["storage_backend"] == "local"
            secret_value = get_settings().SECRET_KEY
            assert secret_value not in cfg_resp.text

            # Admin model availability and registry sync.
            avail = client.get(
                "/api/v1/admin/models/availability", headers=admin_headers
            )
            assert avail.status_code == 200
            avail_data = avail.json()["data"]
            assert avail_data["health"]["overall_status"] in {"ready", "partial", "not_ready"}
            assert len(avail_data["family_readiness"]) == 6
            assert avail_data["health"]["onnxruntime_installed"] is True
            assert avail_data["health"]["patchcore_ready"] is True
            assert avail_data["health"]["yolo_defect_ready"] is False
            assert len(avail_data["health"]["approved_patchcore_models"]) == 8
            avail_families = {f["family_id"]: f for f in avail_data["family_readiness"]}
            assert avail_families["electronic_pcbs"]["readiness_status"] == "LIMITED"
            assert len(avail_families["electronic_pcbs"]["approved_patchcore_models"]) == 4
            assert avail_families["plastic_products"]["readiness_status"] == "PROXY_ONLY"
            assert len(avail_families["plastic_products"]["approved_patchcore_models"]) == 4
            for fam in avail_families.values():
                assert fam["readiness_status"] != "READY"
                assert fam["approved_yolo_models"] == []

            sync = client.post("/api/v1/admin/registries/sync", headers=admin_headers)
            assert sync.status_code == 200, sync.text
            sync_data = sync.json()["data"]
            assert "model_registry" in sync_data
            assert "dataset_registry" in sync_data
            assert (
                sync_data["model_registry"]["versions_created"]
                + sync_data["model_registry"]["versions_updated"]
                == 8
            )

            # Operator login + RBAC denials on admin routes.
            op_login = client.post(
                "/api/v1/auth/login",
                json={"email": operator_email, "password": password},
            )
            assert op_login.status_code == 200
            op_headers = {"Authorization": f"Bearer {op_login.json()['data']['access_token']}"}
            assert client.get("/api/v1/admin/audit-logs", headers=op_headers).status_code == 403
            assert client.get("/api/v1/admin/config", headers=op_headers).status_code == 403
            assert (
                client.get(
                    "/api/v1/admin/models/availability", headers=op_headers
                ).status_code
                == 403
            )
            assert client.post("/api/v1/admin/registries/sync", headers=op_headers).status_code == 403
    finally:
        if created_factory_id is not None:
            with Session(get_engine()) as session:
                session.execute(
                    delete(AuditLog).where(AuditLog.factory_id == created_factory_id)
                )
                session.execute(
                    delete(User).where(User.factory_id == created_factory_id)
                )
                session.execute(delete(Factory).where(Factory.id == created_factory_id))
                session.commit()


@pytest.mark.postgres
def test_models_datasets_product_family_readiness_and_report_metadata(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("AUTH_MODE", "jwt")
    get_settings.cache_clear()
    _require_test_db()
    clear_hash_cache()

    admin_email = f"gov-views-{uuid.uuid4().hex[:8]}@test.local"
    password = "StrongPass123!"
    created_factory_id: uuid.UUID | None = None
    report_id: uuid.UUID | None = None

    app = create_app(get_settings())
    try:
        with TestClient(app) as client:
            reg = client.post(
                "/api/v1/auth/register",
                json={"name": "Views Admin", "email": admin_email, "password": password},
            )
            assert reg.status_code == 201, reg.text
            reg_data = reg.json()["data"]
            created_factory_id = uuid.UUID(reg_data["factory_id"])
            headers = {"Authorization": f"Bearer {reg_data['access_token']}"}

            # Model health & versions.
            health = client.get("/api/v1/models/health", headers=headers)
            assert health.status_code == 200
            hdata = health.json()["data"]
            assert hdata["overall_status"] in {"ready", "partial", "not_ready"}
            artifact_roles = {a["artifact_role"] for a in hdata["artifacts"]}
            assert {"pretrained_base", "feature_extractor", "memory_bank"}.issubset(
                artifact_roles
            )
            assert hdata["patchcore_ready"] is True
            assert hdata["yolo_defect_ready"] is False
            assert len(hdata["approved_patchcore_models"]) == 8
            assert hdata["approved_yolo_models"] == []
            versions = client.get("/api/v1/models/versions", headers=headers)
            assert versions.status_code == 200
            version_list = versions.json()["data"]["versions"]
            assert len(version_list) == 8
            assert all(
                v["model_type"] == "patchcore_anomaly"
                and v["is_approved_and_verified"]
                and v["checksum_verified"]
                and v["runtime_supported"]
                for v in version_list
            )
            if hdata["yolo_defect_ready"]:
                assert any(
                    v["model_type"] == "yolo_known_defect" and v["is_approved_and_verified"]
                    for v in version_list
                )

            # Per-family profile readiness endpoint.
            profiles = client.get("/api/v1/models/profiles/status", headers=headers)
            assert profiles.status_code == 200
            profile_list = profiles.json()["data"]
            assert len(profile_list) == 6
            allowed_statuses = {
                "READY",
                "LIMITED",
                "PROXY_ONLY",
                "MODEL_UNAVAILABLE",
                "INSUFFICIENT_REFERENCE_DATA",
                "MANUAL_REVIEW_REQUIRED",
            }
            assert {p["readiness_status"] for p in profile_list}.issubset(allowed_statuses)
            by_family = {p["family_id"]: p for p in profile_list}
            assert by_family["electronic_pcbs"]["readiness_status"] == "LIMITED"
            assert len(by_family["electronic_pcbs"]["approved_patchcore_models"]) == 4
            assert by_family["plastic_products"]["readiness_status"] == "PROXY_ONLY"
            assert len(by_family["plastic_products"]["approved_patchcore_models"]) == 4
            for fam_id in ("metal_components", "automotive_parts", "textile_fabric", "bottles_packaging"):
                assert by_family[fam_id]["readiness_status"] == "INSUFFICIENT_REFERENCE_DATA"
                assert by_family[fam_id]["approved_patchcore_models"] == []
            for fam in profile_list:
                assert fam["readiness_status"] != "READY"
                assert fam["approved_yolo_models"] == []

            family = client.get(
                "/api/v1/product-families/electronic_pcbs/readiness", headers=headers
            )
            assert family.status_code == 200
            family_data = family.json()["data"]
            assert family_data["family_id"] == "electronic_pcbs"
            assert family_data["readiness_status"] == "LIMITED"
            assert "patchcore-visa-pcb1-top-down:v1.0.0" in family_data["approved_patchcore_models"]
            assert (
                client.get(
                    "/api/v1/product-families/does_not_exist/readiness", headers=headers
                ).status_code
                == 404
            )

            # Dataset registry detail, category coverage, provenance.
            visa = client.get("/api/v1/datasets/visa", headers=headers)
            assert visa.status_code == 200
            vdata = visa.json()["data"]
            assert vdata["license_verified"] is True
            assert vdata["download_approved_by_user"] is True
            assert vdata["attribution_requirements"]
            assert vdata["local_archive_status"] in {
                "available",
                "download_in_progress",
                "not_downloaded",
            }
            assert client.get("/api/v1/datasets/deeppcb", headers=headers).status_code == 404
            assert client.get("/api/v1/datasets/unknown_ds", headers=headers).status_code == 404

            coverage = client.get("/api/v1/datasets/category-coverage", headers=headers)
            assert coverage.status_code == 200
            assert len(coverage.json()["data"]["families"]) == 6

            provenance = client.get("/api/v1/datasets/provenance", headers=headers)
            assert provenance.status_code == 200
            keys = {e["dataset_key"] for e in provenance.json()["data"]["provenance"]}
            assert {"visa", "btad", "plastic_shampoo_bottle"}.issubset(keys)

            # Report metadata endpoint for a queued report row.
            with Session(get_engine()) as session:
                report = Report(
                    factory_id=created_factory_id,
                    report_type="summary",
                    filters={"note": "metadata-test"},
                    status="queued",
                )
                session.add(report)
                session.commit()
                session.refresh(report)
                report_id = report.id
            meta = client.get(
                f"/api/v1/reports/{report_id}/metadata", headers=headers
            )
            assert meta.status_code == 200
            body = meta.json()["data"]
            assert body["report_id"] == str(report_id)
            assert body["download_available"] is False
            assert body["artifact_metadata"] is None
            assert (
                client.get(
                    f"/api/v1/reports/{uuid.uuid4()}/metadata", headers=headers
                ).status_code
                == 404
            )
    finally:
        with Session(get_engine()) as session:
            if report_id is not None:
                session.execute(delete(Report).where(Report.id == report_id))
            if created_factory_id is not None:
                session.execute(
                    delete(AuditLog).where(AuditLog.factory_id == created_factory_id)
                )
                session.execute(
                    delete(User).where(User.factory_id == created_factory_id)
                )
                session.execute(delete(Factory).where(Factory.id == created_factory_id))
            session.commit()
