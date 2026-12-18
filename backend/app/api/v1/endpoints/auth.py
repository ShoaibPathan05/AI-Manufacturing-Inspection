"""Authentication and current-user identity endpoints."""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select

from app.api.deps import CurrentContextDep, DBSession, RequestIdDep
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import (
    ALLOWED_ROLES,
    create_access_token,
    ensure_demo_scope_rows,
    get_token_revocation_store,
    hash_password,
    verify_password,
)
from app.models.factory import Factory, User
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.services.governance import (
    ROLE_PERMISSIONS,
    ensure_rbac_seeded,
    get_rbac_catalog,
    record_audit_log,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not _EMAIL_RE.match(cleaned):
        raise ValueError("email must be a valid email address.")
    return cleaned


def _require_jwt_endpoints_enabled() -> None:
    """Keep AUTH_MODE='demo' contract: password auth routes do not exist in demo mode."""
    if get_settings().AUTH_MODE == "demo":
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Password authentication endpoints are disabled in AUTH_MODE='demo'.",
        )


def require_jwt_auth_routes() -> None:
    """Route guard executed before payload validation to keep demo-mode 404 behavior."""
    _require_jwt_endpoints_enabled()


class AuthMeOut(BaseModel):
    """Current authenticated or demo user context."""

    user_id: str
    factory_id: str
    role: str
    auth_mode: str
    is_demo: bool
    name: str | None = None
    email: str | None = None
    permissions: list[str] = Field(default_factory=list)


class TokenIssueRequest(BaseModel):
    """Development/demo token issuance request for an active factory user."""

    email: str = Field(min_length=3, max_length=255)


class TokenIssueOut(BaseModel):
    """Signed HS256 JWT token response."""

    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user_id: str
    factory_id: str
    role: str


class RegisterRequest(BaseModel):
    """Self-service factory registration request (JWT mode only)."""

    name: str = Field(min_length=1, max_length=150)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    factory_name: str | None = Field(default=None, min_length=1, max_length=200)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _normalize_email(value)

    @field_validator("name", "factory_name")
    @classmethod
    def strip_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Value must not be blank.")
        return cleaned


class LoginRequest(BaseModel):
    """Email/password login request (JWT mode only)."""

    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)
    factory_id: uuid.UUID | None = None

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _normalize_email(value)


class AuthTokenOut(BaseModel):
    """Issued JWT token with identity details."""

    access_token: str
    token_type: str = "bearer"
    expires_in_seconds: int
    expires_in_minutes: int
    user_id: uuid.UUID
    factory_id: uuid.UUID
    role: str
    name: str
    email: str


class LogoutOut(BaseModel):
    """Logout confirmation including whether the presented JWT was revoked."""

    logged_out: bool
    token_revoked: bool


class RoleCatalogItemOut(BaseModel):
    """Role definition with assigned permission codes."""

    role: str
    display_name: str
    description: str | None = None
    permissions: list[str] = Field(default_factory=list)


class RolesCatalogOut(BaseModel):
    """RBAC catalog and current caller permissions."""

    current_role: str
    current_permissions: list[str] = Field(default_factory=list)
    roles: list[RoleCatalogItemOut] = Field(default_factory=list)


@router.get(
    "/me",
    response_model=ApiEnvelope[AuthMeOut],
    summary="Retrieve the current user identity, factory scope, and role",
)
def get_me(
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[AuthMeOut]:
    user = db.scalar(select(User).where(User.id == ctx.user_id))
    return ApiEnvelope(
        data=AuthMeOut(
            user_id=str(ctx.user_id),
            factory_id=str(ctx.factory_id),
            role=ctx.role,
            auth_mode=ctx.auth_mode,
            is_demo=ctx.is_demo,
            name=user.name if user else None,
            email=user.email if user else None,
            permissions=list(ROLE_PERMISSIONS.get(ctx.role, ())),
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/roles",
    response_model=ApiEnvelope[RolesCatalogOut],
    summary="List RBAC roles, permission matrix, and current caller permissions",
)
def list_roles(
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[RolesCatalogOut]:
    ensure_rbac_seeded(db)
    catalog = get_rbac_catalog(db)
    db.commit()
    return ApiEnvelope(
        data=RolesCatalogOut(
            current_role=ctx.role,
            current_permissions=list(ROLE_PERMISSIONS.get(ctx.role, ())),
            roles=[RoleCatalogItemOut(**item) for item in catalog],
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.post(
    "/register",
    response_model=ApiEnvelope[AuthTokenOut],
    status_code=201,
    dependencies=[Depends(require_jwt_auth_routes)],
    summary="Register a new factory administrator account (JWT mode only)",
)
def register(
    payload: RegisterRequest,
    db: DBSession,
    request_id: RequestIdDep,
) -> ApiEnvelope[AuthTokenOut]:
    _require_jwt_endpoints_enabled()
    cfg = get_settings()
    existing = db.scalar(
        select(User).where(func.lower(User.email) == payload.email.strip().lower())
    )
    if existing is not None:
        raise AppError(
            status_code=409,
            code="RESOURCE_CONFLICT",
            message="An account with this email already exists.",
        )

    factory = Factory(
        name=payload.factory_name or f"{payload.name}'s Factory",
        settings={"registration": "local_jwt"},
    )
    db.add(factory)
    db.flush()
    user = User(
        factory_id=factory.id,
        name=payload.name,
        email=payload.email,
        role="admin",
        password_hash=hash_password(payload.password),
        active=True,
    )
    db.add(user)
    db.flush()
    record_audit_log(
        db,
        action="auth.register",
        resource_type="user",
        factory_id=factory.id,
        actor_user_id=user.id,
        resource_id=str(user.id),
        request_id=request_id,
        details={"role": "admin", "factory_name": factory.name},
    )
    db.commit()
    token, expires_in = create_access_token(
        user_id=user.id,
        factory_id=factory.id,
        role=user.role,
        settings=cfg,
    )
    return ApiEnvelope(
        data=AuthTokenOut(
            access_token=token,
            expires_in_seconds=expires_in,
            expires_in_minutes=expires_in // 60,
            user_id=user.id,
            factory_id=factory.id,
            role=user.role,
            name=user.name,
            email=user.email,
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.post(
    "/login",
    response_model=ApiEnvelope[AuthTokenOut],
    dependencies=[Depends(require_jwt_auth_routes)],
    summary="Authenticate with email and password and issue a JWT (JWT mode only)",
)
def login(
    payload: LoginRequest,
    db: DBSession,
    request_id: RequestIdDep,
) -> ApiEnvelope[AuthTokenOut]:
    _require_jwt_endpoints_enabled()
    cfg = get_settings()
    conditions = [
        func.lower(User.email) == payload.email.strip().lower(),
        User.active.is_(True),
    ]
    if payload.factory_id is not None:
        conditions.append(User.factory_id == payload.factory_id)
    matches = db.scalars(select(User).where(*conditions)).all()
    if len(matches) > 1:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="Multiple accounts match this email; specify factory_id.",
        )
    if not matches:
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Invalid email or password.",
        )
    user = matches[0]
    if not verify_password(payload.password, user.password_hash):
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Invalid email or password.",
        )
    if user.factory_id is None:
        raise AppError(
            status_code=403,
            code="FORBIDDEN",
            message="User is not associated with a factory.",
        )
    role = user.role.strip().lower()
    if role not in ALLOWED_ROLES:
        raise AppError(
            status_code=403,
            code="FORBIDDEN",
            message="User role is not permitted.",
        )
    record_audit_log(
        db,
        action="auth.login",
        resource_type="user",
        factory_id=user.factory_id,
        actor_user_id=user.id,
        resource_id=str(user.id),
        request_id=request_id,
        details={"role": role},
    )
    db.commit()
    token, expires_in = create_access_token(
        user_id=user.id,
        factory_id=user.factory_id,
        role=role,
        settings=cfg,
    )
    return ApiEnvelope(
        data=AuthTokenOut(
            access_token=token,
            expires_in_seconds=expires_in,
            expires_in_minutes=expires_in // 60,
            user_id=user.id,
            factory_id=user.factory_id,
            role=role,
            name=user.name,
            email=user.email,
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.post(
    "/logout",
    response_model=ApiEnvelope[LogoutOut],
    dependencies=[Depends(require_jwt_auth_routes)],
    summary="Log out current JWT by revoking its token ID (JWT mode only)",
)
def logout(
    request: Request,
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[LogoutOut]:
    _require_jwt_endpoints_enabled()
    cfg = get_settings()
    revoked = False
    auth_header = request.headers.get("Authorization", "")
    _, _, token = auth_header.partition(" ")
    if token.strip():
        try:
            claims: dict[str, Any] = jwt.decode(
                token.strip(),
                cfg.SECRET_KEY,
                algorithms=[cfg.JWT_ALGORITHM],
                options={"verify_exp": False},
            )
            jti = claims.get("jti")
            exp = claims.get("exp")
            if isinstance(jti, str) and jti and isinstance(exp, (int, float)):
                get_token_revocation_store().revoke(jti, float(exp))
                revoked = True
        except jwt.PyJWTError:
            revoked = False
    record_audit_log(
        db,
        action="auth.logout",
        resource_type="user",
        ctx=ctx,
        resource_id=str(ctx.user_id),
        request_id=request_id,
        details={"token_revoked": revoked},
    )
    db.commit()
    return ApiEnvelope(
        data=LogoutOut(logged_out=True, token_revoked=revoked),
        meta=ResponseMeta(request_id=request_id),
    )


@router.post(
    "/token",
    response_model=ApiEnvelope[TokenIssueOut],
    summary="Issue a signed JWT for an active user (development/test/demo environments only)",
)
def issue_dev_token(
    payload: TokenIssueRequest,
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[TokenIssueOut]:
    cfg = get_settings()
    if cfg.APP_ENV == "production" and cfg.AUTH_MODE != "demo":
        raise AppError(
            status_code=403,
            code="FORBIDDEN",
            message="Passwordless token issuance is disabled in production.",
        )

    ensure_demo_scope_rows(db, ctx, cfg)
    db.commit()

    user = db.scalar(
        select(User).where(
            User.factory_id == ctx.factory_id,
            User.email == payload.email.strip().lower(),
            User.active.is_(True),
        )
    )
    if user is None:
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Active user with the specified email was not found in this factory.",
        )
    role = user.role.strip().lower()
    if role not in ALLOWED_ROLES:
        raise AppError(
            status_code=403,
            code="FORBIDDEN",
            message="User role is not permitted for token issuance.",
        )

    exp = datetime.now(timezone.utc) + timedelta(minutes=cfg.ACCESS_TOKEN_EXPIRE_MINUTES)
    claims: dict[str, Any] = {
        "sub": str(user.id),
        "factory_id": str(user.factory_id),
        "role": role,
        "exp": exp,
    }
    token = jwt.encode(claims, cfg.SECRET_KEY, algorithm=cfg.JWT_ALGORITHM)
    return ApiEnvelope(
        data=TokenIssueOut(
            access_token=token,
            expires_in_minutes=cfg.ACCESS_TOKEN_EXPIRE_MINUTES,
            user_id=str(user.id),
            factory_id=str(user.factory_id),
            role=role,
        ),
        meta=ResponseMeta(request_id=request_id),
    )
