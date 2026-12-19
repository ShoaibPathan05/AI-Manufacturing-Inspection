"""PostgreSQL engine, connection pool, session dependency, and connectivity check."""

from __future__ import annotations

import logging
from collections.abc import Generator, Iterator
from contextlib import contextmanager

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.logging import redact_sensitive

logger = logging.getLogger(__name__)

_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def create_postgres_engine(database_url: str | None = None) -> Engine:
    """Create a pooled SQLAlchemy 2.x engine strictly for PostgreSQL."""
    settings = get_settings()
    url = database_url or settings.effective_database_url
    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://") :]
    if not url.startswith(("postgresql://", "postgresql+psycopg2://")):
        raise ValueError(
            "Invalid database URL: only PostgreSQL (psycopg2) connections are permitted."
        )

    return create_engine(
        url,
        echo=settings.DB_ECHO,
        pool_pre_ping=True,
        pool_size=settings.DB_POOL_SIZE,
        max_overflow=settings.DB_MAX_OVERFLOW,
        pool_timeout=settings.DB_POOL_TIMEOUT_SECONDS,
        future=True,
    )


def get_engine() -> Engine:
    """Return cached PostgreSQL engine instance."""
    global _engine
    if _engine is None:
        _engine = create_postgres_engine()
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Return cached SQLAlchemy session factory."""
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(
            bind=get_engine(),
            class_=Session,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
    return _session_factory


def reset_engine() -> None:
    """Dispose and clear cached engine and session factory (used in tests/shutdown)."""
    global _engine, _session_factory
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _session_factory = None


def get_db() -> Generator[Session, None, None]:
    """Yield a transactional SQLAlchemy session for FastAPI request handlers."""
    session = get_session_factory()()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


@contextmanager
def session_scope() -> Iterator[Session]:
    """Transactional scope: commit on success, rollback on failure, always close."""
    session = get_session_factory()()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def check_database_connectivity() -> tuple[bool, str | None]:
    """Verify PostgreSQL connectivity using a lightweight SELECT 1 probe."""
    try:
        engine = get_engine()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True, None
    except SQLAlchemyError as exc:
        safe_msg = redact_sensitive(str(exc.__class__.__name__))
        logger.warning("Database connectivity probe failed: %s", safe_msg)
        return False, safe_msg
    except Exception as exc:  # pragma: no cover - defensive guard for invalid driver/config
        safe_msg = redact_sensitive(str(exc.__class__.__name__))
        logger.warning("Unexpected database probe error: %s", safe_msg)
        return False, safe_msg
