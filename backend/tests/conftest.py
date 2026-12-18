"""Shared pytest fixtures for backend unit and integration tests."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

# Provide safe isolated defaults before importing application modules so tests do not
# depend on a developer's local .env file. Prefer explicit process env vars, then
# non-secret DATABASE_URL / TEST_DATABASE_URL from backend/.env, then inert fallback.
def _load_dotenv_test_urls() -> dict[str, str]:
    env_path = Path(__file__).resolve().parents[1] / ".env"
    values: dict[str, str] = {}
    if env_path.is_file():
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            if key in {"DATABASE_URL", "TEST_DATABASE_URL"}:
                values[key] = value.strip().strip('"').strip("'")
    return values


_dotenv_urls = _load_dotenv_test_urls()
os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault(
    "DATABASE_URL",
    _dotenv_urls.get(
        "DATABASE_URL",
        "postgresql+psycopg2://test_user:test_pass@127.0.0.1:5432/test_inspection_db",
    ),
)
os.environ.setdefault(
    "TEST_DATABASE_URL",
    _dotenv_urls.get(
        "TEST_DATABASE_URL",
        "postgresql+psycopg2://test_user:test_pass@127.0.0.1:5432/test_inspection_db",
    ),
)
os.environ.setdefault("SECRET_KEY", "test-secret-key-at-least-32-characters-long")
os.environ.setdefault("LOG_LEVEL", "INFO")

from app.core.config import get_settings  # noqa: E402
from app.core.security import reset_rate_limiter  # noqa: E402
from app.db.session import reset_engine  # noqa: E402
from app.integrations.ai_model import reset_inference_orchestrator  # noqa: E402
from app.services.storage import reset_storage_backend  # noqa: E402


@pytest.fixture(autouse=True)
def _clear_caches():
    """Reset settings, storage, orchestrator, rate limiter, and engine caches between tests."""
    get_settings.cache_clear()
    reset_inference_orchestrator()
    reset_storage_backend()
    reset_rate_limiter()
    reset_engine()
    yield
    get_settings.cache_clear()
    reset_inference_orchestrator()
    reset_storage_backend()
    reset_rate_limiter()
    reset_engine()


@pytest.fixture(scope="session")
def backend_root() -> Path:
    """Return path to backend/ root directory."""
    return Path(__file__).resolve().parents[1]
