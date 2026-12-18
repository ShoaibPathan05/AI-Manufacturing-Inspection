"""Integration tests for Alembic offline DDL (BE-06) and FastAPI core (BE-07)."""

from __future__ import annotations

import io
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import pytest
from alembic import command
from alembic.config import Config
from fastapi import APIRouter
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.api.deps import get_pagination
from app.core.exceptions import AppError
from app.main import create_app
from app.schemas.common import build_pagination_meta


def _make_alembic_config(backend_root: Path, stdout_buf: io.StringIO) -> Config:
    cfg = Config(str(backend_root / "alembic.ini"), stdout=stdout_buf)
    cfg.set_main_option("script_location", str(backend_root / "migrations"))
    return cfg


def test_alembic_offline_upgrade_and_downgrade_sql(backend_root: Path) -> None:
    up_buf = io.StringIO()
    cfg_up = _make_alembic_config(backend_root, up_buf)
    with redirect_stdout(up_buf):
        command.upgrade(cfg_up, "head", sql=True)
    upgrade_sql = up_buf.getvalue()

    for table in (
        "CREATE TABLE factories",
        "CREATE TABLE users",
        "CREATE TABLE products",
        "CREATE TABLE product_reference_images",
        "CREATE TABLE batches",
        "CREATE TABLE production_lines",
        "CREATE TABLE machines",
        "CREATE TABLE cameras",
        "CREATE TABLE sensor_readings",
        "CREATE TABLE inspections",
        "CREATE TABLE defects",
        "CREATE TABLE model_runs",
        "CREATE TABLE quality_rule_versions",
        "CREATE TABLE inspection_reviews",
        "CREATE TABLE feedback_dataset_items",
        "CREATE TABLE reports",
    ):
        assert table in upgrade_sql

    down_buf = io.StringIO()
    cfg_down = _make_alembic_config(backend_root, down_buf)
    with redirect_stdout(down_buf):
        command.downgrade(cfg_down, "0001_initial_schema:base", sql=True)
    downgrade_sql = down_buf.getvalue()
    assert "DROP TABLE factories" in downgrade_sql
    assert "DROP TABLE reports" in downgrade_sql


def test_fastapi_health_ok_and_degraded_and_openapi() -> None:
    app = create_app()
    client = TestClient(app)

    with patch("app.main.check_database_connectivity", return_value=(True, None)):
        resp = client.get("/health", headers={"X-Request-ID": "req-health-check"})
    assert resp.status_code == 200
    assert resp.headers["X-Request-ID"] == "req-health-check"
    body = resp.json()
    assert body["data"]["status"] == "ok"
    assert body["data"]["database"]["status"] == "connected"
    assert body["data"]["api_v1_prefix"] == "/api/v1"
    assert body["meta"]["request_id"] == "req-health-check"

    with patch("app.main.check_database_connectivity", return_value=(False, "OperationalError")):
        degraded = client.get("/health")
    assert degraded.status_code == 200
    assert degraded.json()["data"]["status"] == "degraded"
    assert degraded.json()["data"]["database"]["status"] == "unavailable"

    openapi_resp = client.get("/openapi.json")
    assert openapi_resp.status_code == 200
    assert "/health" in openapi_resp.json()["paths"]

    docs_resp = client.get("/docs")
    assert docs_resp.status_code == 200


def test_health_reports_model_readiness_without_exposing_paths() -> None:
    app = create_app()
    client = TestClient(app)
    with patch("app.main.check_database_connectivity", return_value=(True, None)):
        resp = client.get("/health")
    assert resp.status_code == 200
    models = resp.json()["data"]["models"]
    assert models["status"] in {"ready", "partial", "not_ready"}
    assert models["yolo"] in {"available", "unavailable"}
    assert models["patchcore"] in {"available", "unavailable"}
    assert "ai-model" not in resp.text
    assert "weights" not in resp.text
    assert "C:" not in resp.text


def test_request_id_header_is_sanitized_or_generated() -> None:
    app = create_app()
    client = TestClient(app)
    with patch("app.main.check_database_connectivity", return_value=(True, None)):
        resp = client.get("/health", headers={"X-Request-ID": "bad id/../value"})
    assert resp.status_code == 200
    generated = resp.headers["X-Request-ID"]
    assert generated.startswith("req-")
    assert "/" not in generated and " " not in generated
    assert resp.json()["meta"]["request_id"] == generated


def test_pagination_defaults_and_metadata() -> None:
    defaults = get_pagination()
    assert (defaults.page, defaults.page_size, defaults.offset) == (1, 20, 0)
    third = get_pagination(page=3, page_size=10)
    assert third.offset == 20

    meta = build_pagination_meta(page=3, page_size=10, total=25)
    assert meta.model_dump() == {"page": 3, "page_size": 10, "total": 25, "total_pages": 3}
    empty = build_pagination_meta(page=1, page_size=20, total=0)
    assert empty.total_pages == 0
    with pytest.raises(ValueError):
        build_pagination_meta(page=1, page_size=101, total=1)


def test_api_v1_router_and_standard_error_envelopes() -> None:
    app = create_app()

    probe_router = APIRouter()

    @probe_router.get("/_test/ok")
    def _ok():
        return {"data": {"alive": True}, "meta": {"request_id": "req-ok"}}

    @probe_router.get("/_test/boom")
    def _boom():
        raise RuntimeError("sensitive local path C:/secret/db")

    @probe_router.get("/_test/app-error")
    def _app_error():
        raise AppError(status_code=400, code="INVALID_INPUT", message="Bad parameter", details={"field": "x"})

    @probe_router.get("/_test/validate/{item_id}")
    def _validate(item_id: int):
        return {"data": {"item_id": item_id}}

    app.include_router(probe_router, prefix="/api/v1")
    client = TestClient(app, raise_server_exceptions=False)

    # Mounted under /api/v1
    ok_resp = client.get("/api/v1/_test/ok")
    assert ok_resp.status_code == 200
    assert ok_resp.json()["data"]["alive"] is True

    # 404 envelope
    not_found = client.get("/api/v1/does-not-exist")
    assert not_found.status_code == 404
    nf_json = not_found.json()
    assert nf_json["error"]["code"] == "NOT_FOUND"
    assert nf_json["request_id"].startswith("req-")

    # 422 validation envelope
    val_resp = client.get("/api/v1/_test/validate/not-an-int")
    assert val_resp.status_code == 422
    val_json = val_resp.json()
    assert val_json["error"]["code"] == "VALIDATION_ERROR"
    assert isinstance(val_json["error"]["details"], list)
    assert val_json["request_id"].startswith("req-")

    # AppError envelope
    app_err = client.get("/api/v1/_test/app-error")
    assert app_err.status_code == 400
    assert app_err.json()["error"] == {
        "code": "INVALID_INPUT",
        "message": "Bad parameter",
        "details": {"field": "x"},
    }

    # 500 masks sensitive internal message
    err_500 = client.get("/api/v1/_test/boom")
    assert err_500.status_code == 500
    err_json = err_500.json()
    assert err_json["error"]["code"] == "INTERNAL_SERVER_ERROR"
    assert "C:/secret/db" not in err_json["error"]["message"]
    assert err_json["request_id"].startswith("req-")


@pytest.mark.postgres
def test_live_postgres_migration_downgrade_and_idempotent_seed(backend_root: Path) -> None:
    """Apply/revert migrations and seed twice on an isolated live PostgreSQL test database.

    Skips (never fakes via SQLite) when PostgreSQL is unavailable. Refuses to run
    destructive downgrade/seed checks against a database whose name lacks 'test'.
    """
    from app.core.config import get_settings
    from app.db.seed import seed_development_data
    from app.db.session import check_database_connectivity, reset_engine

    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")

    settings = get_settings()
    database_url = settings.effective_database_url
    parsed = make_url(database_url)
    db_name = (parsed.database or "").lower()
    if "test" not in db_name:
        pytest.fail("Refusing live migration test against non-test PostgreSQL database")

    expected_tables = {
        "factories",
        "users",
        "products",
        "product_reference_images",
        "batches",
        "production_lines",
        "machines",
        "cameras",
        "sensor_readings",
        "inspections",
        "defects",
        "model_runs",
        "quality_rule_versions",
        "inspection_reviews",
        "feedback_dataset_items",
        "reports",
    }
    cfg = Config(str(backend_root / "alembic.ini"), stdout=io.StringIO())
    cfg.set_main_option("script_location", str(backend_root / "migrations"))
    engine = create_engine(database_url, pool_pre_ping=True)

    try:
        command.upgrade(cfg, "head")
        tables_after_upgrade = set(inspect(engine).get_table_names())
        assert expected_tables.issubset(tables_after_upgrade)
        assert "alembic_version" in tables_after_upgrade
        with engine.connect() as conn:
            assert conn.execute(text("SELECT 1")).scalar_one() == 1

        command.downgrade(cfg, "base")
        tables_after_downgrade = set(inspect(engine).get_table_names())
        assert expected_tables.isdisjoint(tables_after_downgrade)

        command.upgrade(cfg, "head")
        assert expected_tables.issubset(set(inspect(engine).get_table_names()))

        with Session(engine) as session:
            first_counts = seed_development_data(session)
        assert first_counts == {
            "factories": 1,
            "users": 1,
            "quality_rule_versions": 1,
            "products": 2,
            "batches": 1,
        }
        with Session(engine) as session:
            second_counts = seed_development_data(session)
        assert second_counts == {
            "factories": 0,
            "users": 0,
            "quality_rule_versions": 0,
            "products": 0,
            "batches": 0,
        }
    finally:
        engine.dispose()
        reset_engine()
