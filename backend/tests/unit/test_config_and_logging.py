"""Unit tests for configuration validation (BE-03) and structured logging."""

from __future__ import annotations

import json
import logging

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.core.logging import StructuredJsonFormatter, configure_logging, redact_sensitive, request_id_ctx


def test_settings_load_valid_postgres_config() -> None:
    settings = Settings(
        _env_file=None,
        APP_ENV="development",
        DATABASE_URL="postgresql+psycopg2://user:pass@localhost:5432/mfg_db",
        SECRET_KEY="super-secret-dev-key-value",
        CORS_ORIGINS="http://localhost:5173, http://127.0.0.1:5173",
    )
    assert settings.effective_database_url == "postgresql+psycopg2://user:pass@localhost:5432/mfg_db"
    assert settings.cors_origins_list == ["http://localhost:5173", "http://127.0.0.1:5173"]
    assert settings.API_V1_PREFIX == "/api/v1"


def test_settings_use_test_database_url_when_in_test_env() -> None:
    settings = Settings(
        _env_file=None,
        APP_ENV="test",
        DATABASE_URL="postgresql+psycopg2://user:pass@localhost:5432/main_db",
        TEST_DATABASE_URL="postgresql+psycopg2://user:pass@localhost:5432/test_db",
        SECRET_KEY="super-secret-test-key-value",
    )
    assert settings.effective_database_url == "postgresql+psycopg2://user:pass@localhost:5432/test_db"


def test_settings_load_extended_env_example_values(backend_root) -> None:
    settings = Settings(_env_file=str(backend_root / ".env.example"))
    assert settings.MODEL_DEVICE == "cpu"
    assert settings.DEFAULT_QUALITY_RULE_VERSION == "v1"
    assert settings.DEFAULT_PASS_SCORE_MIN == 90.0
    assert settings.DEFAULT_MANUAL_REVIEW_SCORE_MIN == 70.0
    assert settings.RATE_LIMIT_INSPECTIONS_PER_MINUTE == 30
    assert settings.COPILOT_ENABLED is False
    assert settings.LLM_API_KEY is None
    assert settings.LOCAL_STORAGE_DIR == (backend_root / "storage").resolve()
    assert settings.YOLO_MODEL_PATH == (backend_root.parent / "ai-model" / "weights" / "best.pt").resolve()


def test_env_example_keys_are_all_supported_settings(backend_root) -> None:
    keys = set()
    for raw_line in (backend_root / ".env.example").read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        keys.add(line.split("=", 1)[0].strip())
    assert keys, ".env.example must define settings keys"
    assert keys.issubset(set(Settings.model_fields)), sorted(keys - set(Settings.model_fields))


def test_settings_validate_rule_threshold_order_and_copilot_provider() -> None:
    base = {
        "_env_file": None,
        "DATABASE_URL": "postgresql+psycopg2://user:pass@localhost:5432/mfg_db",
        "SECRET_KEY": "super-secret-dev-key-value",
    }
    with pytest.raises(ValidationError, match="DEFAULT_MANUAL_REVIEW_SCORE_MIN"):
        Settings(
            **base,
            DEFAULT_PASS_SCORE_MIN=70.0,
            DEFAULT_MANUAL_REVIEW_SCORE_MIN=90.0,
        )
    with pytest.raises(ValidationError, match="LLM_PROVIDER"):
        Settings(**base, COPILOT_ENABLED=True)


def test_settings_reject_sqlite_url() -> None:
    with pytest.raises(ValidationError, match="SQLite is not permitted"):
        Settings(
            _env_file=None,
            DATABASE_URL="sqlite:///./inspection.db",
            SECRET_KEY="super-secret-test-key-value",
        )


def test_settings_reject_unsupported_postgres_driver_scheme() -> None:
    with pytest.raises(ValidationError, match="PostgreSQL connection string"):
        Settings(
            _env_file=None,
            DATABASE_URL="postgresql+psycopg://user:pass@localhost:5432/mfg_db",
            SECRET_KEY="super-secret-test-key-value",
        )


def test_settings_require_database_url_and_secret_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("SECRET_KEY", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_settings_reject_placeholder_secret_in_production() -> None:
    with pytest.raises(ValidationError, match="SECRET_KEY"):
        Settings(
            _env_file=None,
            APP_ENV="production",
            DATABASE_URL="postgresql+psycopg2://user:pass@localhost:5432/mfg_db",
            SECRET_KEY="change-me-in-local-env",
        )


def test_logging_redacts_secrets_and_includes_request_id() -> None:
    raw = "Connecting to postgresql+psycopg2://admin:SuperSecret123@db.host:5432/app with Bearer abc.def.ghi"
    redacted = redact_sensitive(raw)
    assert "SuperSecret123" not in redacted
    assert "abc.def.ghi" not in redacted
    assert "postgresql+psycopg2://admin:***@db.host:5432/app" in redacted
    assert "Bearer ***" in redacted

    logger = configure_logging("INFO")
    assert logger.name == "backend"

    formatter = StructuredJsonFormatter()
    token = request_id_ctx.set("req-abc123")
    try:
        record = logging.LogRecord(
            name="test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="DB url postgresql://u:pw@host/db",
            args=(),
            exc_info=None,
        )
        parsed = json.loads(formatter.format(record))
    finally:
        request_id_ctx.reset(token)

    assert parsed["request_id"] == "req-abc123"
    assert "pw@" not in parsed["message"]
    assert "***@" in parsed["message"]
    assert "SuperSecret123" not in redact_sensitive(
        "service_role_key=SuperSecret123 api_key: topsecret123"
    )
    assert "topsecret123" not in redact_sensitive("api_key: topsecret123")
