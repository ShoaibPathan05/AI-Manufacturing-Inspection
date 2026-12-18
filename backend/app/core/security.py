"""Authentication context, RBAC guards, demo context helpers, and rate limiting."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time
import uuid
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import jwt
from fastapi import Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.models.factory import Factory, User

DEMO_FACTORY_ID = uuid.UUID("11111111-1111-4111-8111-111111111111")
DEMO_ADMIN_ID = uuid.UUID("22222222-2222-4222-8222-222222222222")
ALLOWED_ROLES = frozenset({"admin", "supervisor", "operator", "inspector"})


@dataclass(frozen=True, slots=True)
class CurrentContext:
    """Resolved request identity and tenant (factory) scope.

    Note: AUTH_MODE='demo' is development/demo behavior only and must never be
    represented as production authentication security.
    """

    factory_id: uuid.UUID
    user_id: uuid.UUID
    role: str
    auth_mode: Literal["demo", "jwt", "supabase_jwt"]
    is_demo: bool


def resolve_context_from_request(request: Request, settings: Settings | None = None) -> CurrentContext:
    """Resolve CurrentContext from configured AUTH_MODE without inventing auth endpoints."""
    cfg = settings or get_settings()
    if cfg.AUTH_MODE == "demo":
        return CurrentContext(
            factory_id=DEMO_FACTORY_ID,
            user_id=DEMO_ADMIN_ID,
            role="admin",
            auth_mode="demo",
            is_demo=True,
        )

    auth_header = request.headers.get("Authorization", "")
    scheme, _, token = auth_header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Missing or malformed Bearer authentication token.",
        )

    try:
        payload: dict[str, Any] = jwt.decode(
            token.strip(),
            cfg.SECRET_KEY,
            algorithms=[cfg.JWT_ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
    except jwt.PyJWTError as exc:
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Invalid or expired authentication token.",
        ) from exc

    jti = payload.get("jti")
    if isinstance(jti, str) and jti and _token_revocation_store.is_revoked(jti):
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Authentication token has been revoked.",
        )

    raw_user_id = payload.get("sub")
    raw_factory_id = payload.get("factory_id")
    role = str(payload.get("role", "")).strip().lower()
    if not raw_user_id or not raw_factory_id or role not in ALLOWED_ROLES:
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Authentication token is missing required factory or role claims.",
        )

    try:
        user_id = uuid.UUID(str(raw_user_id))
        factory_id = uuid.UUID(str(raw_factory_id))
    except ValueError as exc:
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Authentication token contains malformed UUID claims.",
        ) from exc

    return CurrentContext(
        factory_id=factory_id,
        user_id=user_id,
        role=role,
        auth_mode=cfg.AUTH_MODE,
        is_demo=False,
    )


def ensure_demo_scope_rows(db: Session, ctx: CurrentContext, settings: Settings | None = None) -> None:
    """Ensure seeded demo factory/admin rows exist before FK-scoped demo writes."""
    if not ctx.is_demo:
        return
    cfg = settings or get_settings()
    factory = db.scalar(select(Factory).where(Factory.id == ctx.factory_id))
    if factory is None:
        db.add(
            Factory(
                id=ctx.factory_id,
                name=cfg.DEFAULT_FACTORY_NAME,
                settings={"demo_mode": True},
            )
        )
        db.flush()

    user = db.scalar(select(User).where(User.id == ctx.user_id))
    if user is None:
        db.add(
            User(
                id=ctx.user_id,
                factory_id=ctx.factory_id,
                name="Demo Quality Admin",
                email="demo-admin@example.local",
                role="admin",
                active=True,
            )
        )
        db.flush()


_PASSWORD_ALGORITHM = "pbkdf2_sha256"
_PASSWORD_ITERATIONS = 260_000


def hash_password(password: str) -> str:
    """Hash a password with PBKDF2-HMAC-SHA256 and per-user random salt."""
    if not password or len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), _PASSWORD_ITERATIONS
    ).hex()
    return f"{_PASSWORD_ALGORITHM}${_PASSWORD_ITERATIONS}${salt}${digest}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    """Constant-time verification of a password against a stored PBKDF2 hash."""
    if not password or not stored_hash:
        return False
    try:
        algorithm, iterations_raw, salt, expected = stored_hash.split("$", 3)
        if algorithm != _PASSWORD_ALGORITHM:
            return False
        iterations = int(iterations_raw)
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt), iterations
        ).hex()
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def create_access_token(
    *,
    user_id: uuid.UUID,
    factory_id: uuid.UUID,
    role: str,
    settings: Settings,
    expires_minutes: int | None = None,
) -> tuple[str, int]:
    """Issue a signed JWT access token and return (token, expires_in_seconds)."""
    minutes = expires_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "factory_id": str(factory_id),
        "role": role,
        "type": "access",
        "jti": uuid.uuid4().hex,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=minutes)).timestamp()),
    }
    token = jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, minutes * 60


class TokenRevocationStore:
    """In-memory deny-list for logged-out JWTs (local single-process limitation)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._revoked: dict[str, float] = {}

    def _prune_locked(self, now: float) -> None:
        expired = [jti for jti, exp in self._revoked.items() if exp <= now]
        for jti in expired:
            self._revoked.pop(jti, None)

    def revoke(self, jti: str, expires_at: float) -> None:
        if not jti:
            return
        now = time.time()
        with self._lock:
            self._prune_locked(now)
            self._revoked[jti] = expires_at

    def is_revoked(self, jti: str) -> bool:
        now = time.time()
        with self._lock:
            expires_at = self._revoked.get(jti)
            if expires_at is None:
                return False
            if expires_at <= now:
                self._revoked.pop(jti, None)
                return False
            return True

    def reset(self) -> None:
        with self._lock:
            self._revoked.clear()


_token_revocation_store = TokenRevocationStore()


def get_token_revocation_store() -> TokenRevocationStore:
    return _token_revocation_store


def reset_token_revocation_store() -> None:
    _token_revocation_store.reset()


def ensure_role(ctx: CurrentContext, *allowed_roles: str) -> CurrentContext:
    """Enforce role-based access control on restricted operations."""
    if ctx.role not in allowed_roles:
        raise AppError(
            status_code=403,
            code="FORBIDDEN",
            message="Current role does not have permission to perform this action.",
        )
    return ctx


class SlidingWindowRateLimiter:
    """In-memory per-route/client sliding-window rate limiter for local single-process MVP."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._events: dict[tuple[str, str], deque[float]] = {}

    def check(self, *, bucket: str, client_key: str, max_per_minute: int) -> None:
        now = time.monotonic()
        cutoff = now - 60.0
        key = (bucket, client_key)
        with self._lock:
            history = self._events.setdefault(key, deque())
            while history and history[0] <= cutoff:
                history.popleft()
            if len(history) >= max_per_minute:
                raise AppError(
                    status_code=429,
                    code="RATE_LIMIT_EXCEEDED",
                    message="Too many requests for this endpoint; please wait and retry.",
                )
            history.append(now)

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


_rate_limiter = SlidingWindowRateLimiter()


def get_rate_limiter() -> SlidingWindowRateLimiter:
    return _rate_limiter


def reset_rate_limiter() -> None:
    _rate_limiter.reset()


def rate_limit_dependency(
    bucket: str, limit_getter: Callable[[Settings], int]
) -> Callable[[Request], None]:
    """Build a lightweight FastAPI dependency enforcing per-client per-minute limits."""

    def _check_limit(request: Request) -> None:
        cfg = get_settings()
        client_host = request.client.host if request.client else "unknown"
        _rate_limiter.check(
            bucket=bucket,
            client_key=client_host,
            max_per_minute=limit_getter(cfg),
        )

    return _check_limit
