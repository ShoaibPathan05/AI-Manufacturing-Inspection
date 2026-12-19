"""Administrative system health, user, audit, config, and model availability endpoints."""

from __future__ import annotations

import hashlib
import hmac
import re
import uuid
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, Header, Query, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select

from app.api.deps import (
    DBSession,
    PaginationDep,
    RequestIdDep,
    SupervisorContextDep,
    require_roles,
)
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import ALLOWED_ROLES, CurrentContext, hash_password
from app.db.session import check_database_connectivity
from app.integrations.ai_model import reset_inference_orchestrator
from app.models.factory import User
from app.schemas.common import ApiEnvelope, ResponseMeta, build_pagination_meta
from app.schemas.governance import (
    AdminConfigOut,
    AuditLogOut,
    ConfigOverrideOut,
    FamilyProfileStatusOut,
    ModelArtifactHealthOut,
    ModelAvailabilityOut,
    ModelHealthOut,
    RegistrySyncOut,
)
from app.services import governance

router = APIRouter(prefix="/admin", tags=["Administration"])

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not _EMAIL_RE.match(cleaned):
        raise ValueError("email must be a valid email address.")
    return cleaned


class SystemHealthOut(BaseModel):
    """Non-secret system configuration and component health summary."""

    app_env: str
    app_version: str
    auth_mode: str
    storage_backend: str
    model_device: str
    database_connected: bool
    database_error: str | None = None


class UserSummaryOut(BaseModel):
    """Factory user summary DTO."""

    user_id: uuid.UUID
    factory_id: uuid.UUID | None = None
    name: str
    email: str
    role: str
    active: bool
    created_at: datetime


class UserRoleUpdateRequest(BaseModel):
    """Role assignment payload."""

    role: str = Field(min_length=3, max_length=50)


class UserCreateRequest(BaseModel):
    """Admin user creation payload for the current factory."""

    name: str = Field(min_length=1, max_length=150)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    role: str = Field(default="operator", min_length=3, max_length=50)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("name must not be blank.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _normalize_email(value)


class UserUpdateRequest(BaseModel):
    """Partial user update payload (validated in handler)."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    role: str | None = Field(default=None, min_length=3, max_length=50)
    active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)


def _user_summary(user: User) -> UserSummaryOut:
    return UserSummaryOut(
        user_id=user.id,
        factory_id=user.factory_id,
        name=user.name,
        email=user.email,
        role=user.role,
        active=user.active,
        created_at=user.created_at,
    )


@router.get(
    "/system-health",
    response_model=ApiEnvelope[SystemHealthOut],
    summary="Retrieve administrative system health and active non-secret configuration",
)
def get_system_health(
    ctx: SupervisorContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[SystemHealthOut]:
    _ = ctx
    cfg = get_settings()
    db_ok, db_err = check_database_connectivity()
    return ApiEnvelope(
        data=SystemHealthOut(
            app_env=cfg.APP_ENV,
            app_version=cfg.APP_VERSION,
            auth_mode=cfg.AUTH_MODE,
            storage_backend=cfg.STORAGE_BACKEND,
            model_device=cfg.MODEL_DEVICE,
            database_connected=db_ok,
            database_error=db_err,
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/users",
    response_model=ApiEnvelope[list[UserSummaryOut]],
    summary="List users in the current factory (admin only)",
)
def list_factory_users(
    db: DBSession,
    request_id: RequestIdDep,
    ctx: CurrentContext = Depends(require_roles("admin")),
) -> ApiEnvelope[list[UserSummaryOut]]:
    rows = db.scalars(
        select(User)
        .where(User.factory_id == ctx.factory_id)
        .order_by(User.created_at.asc())
    ).all()
    return ApiEnvelope(
        data=[_user_summary(u) for u in rows],
        meta=ResponseMeta(request_id=request_id),
    )


@router.post(
    "/users",
    response_model=ApiEnvelope[UserSummaryOut],
    status_code=201,
    summary="Create a user in the current factory (admin only)",
)
def create_factory_user(
    payload: UserCreateRequest,
    db: DBSession,
    request_id: RequestIdDep,
    ctx: CurrentContext = Depends(require_roles("admin")),
) -> ApiEnvelope[UserSummaryOut]:
    role = payload.role.strip().lower()
    if role not in ALLOWED_ROLES:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message=f"Invalid role '{role}'. Allowed roles: {sorted(ALLOWED_ROLES)}",
        )
    existing = db.scalar(
        select(User).where(
            User.factory_id == ctx.factory_id,
            func.lower(User.email) == payload.email,
        )
    )
    if existing is not None:
        raise AppError(
            status_code=409,
            code="RESOURCE_CONFLICT",
            message="A user with this email already exists in this factory.",
        )
    user = User(
        factory_id=ctx.factory_id,
        name=payload.name,
        email=payload.email,
        role=role,
        password_hash=hash_password(payload.password),
        active=True,
    )
    db.add(user)
    db.flush()
    governance.record_audit_log(
        db,
        action="user.create",
        resource_type="user",
        ctx=ctx,
        resource_id=str(user.id),
        request_id=request_id,
        details={"email": user.email, "role": user.role},
    )
    db.commit()
    db.refresh(user)
    return ApiEnvelope(data=_user_summary(user), meta=ResponseMeta(request_id=request_id))


@router.patch(
    "/users/{user_id}",
    response_model=ApiEnvelope[UserSummaryOut],
    summary="Update a factory user's name, role, active flag, or password (admin only)",
)
def update_factory_user(
    user_id: uuid.UUID,
    payload: UserUpdateRequest,
    db: DBSession,
    request_id: RequestIdDep,
    ctx: CurrentContext = Depends(require_roles("admin")),
) -> ApiEnvelope[UserSummaryOut]:
    user = db.scalar(
        select(User).where(User.id == user_id, User.factory_id == ctx.factory_id)
    )
    if user is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="User was not found in this factory.",
        )
    changes: dict[str, Any] = {}
    if payload.name is not None:
        cleaned = payload.name.strip()
        if not cleaned:
            raise AppError(
                status_code=422,
                code="VALIDATION_ERROR",
                message="name must not be blank.",
            )
        if cleaned != user.name:
            user.name = cleaned
            changes["name"] = cleaned
    if payload.role is not None:
        new_role = payload.role.strip().lower()
        if new_role not in ALLOWED_ROLES:
            raise AppError(
                status_code=422,
                code="VALIDATION_ERROR",
                message=f"Invalid role '{new_role}'. Allowed roles: {sorted(ALLOWED_ROLES)}",
            )
        if user.id == ctx.user_id and new_role != "admin":
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="An administrator cannot remove their own admin role.",
            )
        if new_role != user.role:
            changes["role_from"] = user.role
            changes["role_to"] = new_role
            user.role = new_role
    if payload.active is not None:
        if user.id == ctx.user_id and payload.active is False:
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="An administrator cannot deactivate their own account.",
            )
        if payload.active != user.active:
            changes["active_from"] = user.active
            changes["active_to"] = payload.active
            user.active = payload.active
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)
        changes["password_updated"] = True
    governance.record_audit_log(
        db,
        action="user.update",
        resource_type="user",
        ctx=ctx,
        resource_id=str(user.id),
        request_id=request_id,
        details=changes,
    )
    db.commit()
    db.refresh(user)
    return ApiEnvelope(data=_user_summary(user), meta=ResponseMeta(request_id=request_id))


@router.patch(
    "/users/{user_id}/role",
    response_model=ApiEnvelope[UserSummaryOut],
    summary="Assign a validated role to a factory user (admin only)",
)
def update_user_role(
    user_id: uuid.UUID,
    payload: UserRoleUpdateRequest,
    db: DBSession,
    request_id: RequestIdDep,
    ctx: CurrentContext = Depends(require_roles("admin")),
) -> ApiEnvelope[UserSummaryOut]:
    new_role = payload.role.strip().lower()
    if new_role not in ALLOWED_ROLES:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message=f"Invalid role '{new_role}'. Allowed roles: {sorted(ALLOWED_ROLES)}",
        )

    user = db.scalar(
        select(User).where(User.id == user_id, User.factory_id == ctx.factory_id)
    )
    if user is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="User was not found in this factory.",
        )
    previous_role = user.role
    user.role = new_role
    governance.record_audit_log(
        db,
        action="user.role_update",
        resource_type="user",
        ctx=ctx,
        resource_id=str(user.id),
        request_id=request_id,
        details={"role_from": previous_role, "role_to": new_role},
    )
    db.commit()
    db.refresh(user)
    return ApiEnvelope(data=_user_summary(user), meta=ResponseMeta(request_id=request_id))


@router.get(
    "/audit-logs",
    response_model=ApiEnvelope[list[AuditLogOut]],
    summary="List factory audit trail entries newest-first (admin only)",
)
def list_audit_logs(
    db: DBSession,
    pagination: PaginationDep,
    request_id: RequestIdDep,
    ctx: CurrentContext = Depends(require_roles("admin")),
    action: Annotated[str | None, Query(max_length=120)] = None,
    resource_type: Annotated[str | None, Query(max_length=80)] = None,
    outcome: Annotated[str | None, Query(max_length=32)] = None,
) -> ApiEnvelope[list[AuditLogOut]]:
    rows, total = governance.list_audit_logs(
        db,
        factory_id=ctx.factory_id,
        offset=pagination.offset,
        limit=pagination.page_size,
        action=action,
        resource_type=resource_type,
        outcome=outcome,
    )
    return ApiEnvelope(
        data=[
            AuditLogOut(
                id=row.id,
                factory_id=row.factory_id,
                actor_user_id=row.actor_user_id,
                action=row.action,
                resource_type=row.resource_type,
                resource_id=row.resource_id,
                request_id=row.request_id,
                outcome=row.outcome,
                details=dict(row.details or {}),
                created_at=row.created_at,
            )
            for row in rows
        ],
        meta=ResponseMeta(
            request_id=request_id,
            pagination=build_pagination_meta(
                page=pagination.page,
                page_size=pagination.page_size,
                total=total,
            ),
        ),
    )


@router.get(
    "/config",
    response_model=ApiEnvelope[AdminConfigOut],
    summary="Retrieve non-secret effective configuration and stored overrides (admin only)",
)
def get_admin_config(
    db: DBSession,
    request_id: RequestIdDep,
    ctx: CurrentContext = Depends(require_roles("admin")),
) -> ApiEnvelope[AdminConfigOut]:
    _ = ctx
    summary = governance.get_system_config_summary(db, get_settings())
    return ApiEnvelope(
        data=AdminConfigOut(
            effective=summary["effective"],
            overrides=[ConfigOverrideOut(**row) for row in summary["overrides"]],
            secrets_exposed=False,
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/models/availability",
    response_model=ApiEnvelope[ModelAvailabilityOut],
    summary="Inspect verified model artifact availability and per-family readiness (admin only)",
)
def get_admin_model_availability(
    db: DBSession,
    request_id: RequestIdDep,
    ctx: CurrentContext = Depends(require_roles("admin")),
) -> ApiEnvelope[ModelAvailabilityOut]:
    cfg = get_settings()
    health = governance.inspect_model_health(cfg)
    versions, _ = governance.inspect_registered_versions(cfg)
    profiles = governance.inspect_model_profiles(db, cfg, factory_id=ctx.factory_id)
    health_out = ModelHealthOut(
        overall_status=health["overall_status"],
        device=health["device"],
        onnxruntime_installed=health["onnxruntime_installed"],
        yolo_defect_ready=health["yolo_defect_ready"],
        patchcore_ready=health["patchcore_ready"],
        approved_yolo_models=health["approved_yolo_models"],
        approved_patchcore_models=health["approved_patchcore_models"],
        registry_error=health["registry_error"],
        artifacts=[ModelArtifactHealthOut(**item) for item in health["artifacts"]],
    )
    return ApiEnvelope(
        data=ModelAvailabilityOut(
            health=health_out,
            registered_version_count=len(versions),
            approved_verified_version_count=sum(
                1 for v in versions if v["is_approved_and_verified"]
            ),
            family_readiness=[FamilyProfileStatusOut(**p) for p in profiles],
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.post(
    "/registries/sync",
    response_model=ApiEnvelope[RegistrySyncOut],
    summary="Mirror approved manifests and dataset registry YAML into database tables (admin only)",
)
def sync_registries(
    db: DBSession,
    request_id: RequestIdDep,
    ctx: CurrentContext = Depends(require_roles("admin")),
) -> ApiEnvelope[RegistrySyncOut]:
    cfg = get_settings()
    try:
        model_counts = governance.sync_model_registry(db, cfg)
        dataset_counts = governance.sync_dataset_registry(db, cfg)
    except Exception as exc:
        db.rollback()
        raise AppError(
            status_code=400,
            code="REGISTRY_SYNC_FAILED",
            message=f"Registry synchronization failed: {exc.__class__.__name__}",
        ) from exc
    governance.record_audit_log(
        db,
        action="registry.sync",
        resource_type="registry",
        ctx=ctx,
        request_id=request_id,
        details={"models": model_counts, "datasets": dataset_counts},
    )
    db.commit()
    return ApiEnvelope(
        data=RegistrySyncOut(model_registry=model_counts, dataset_registry=dataset_counts),
        meta=ResponseMeta(request_id=request_id),
    )


class ArtifactUploadOut(BaseModel):
    """Checksum-verified ML artifact upload confirmation."""

    relative_path: str
    size_bytes: int
    sha256: str


@router.post(
    "/ml-artifacts",
    response_model=ApiEnvelope[ArtifactUploadOut],
    summary="Transfer a gitignored ML artifact onto persistent storage (token-gated, disabled when unset)",
)
async def upload_ml_artifact(
    request_id: RequestIdDep,
    relative_path: Annotated[str, Form()],
    expected_sha256: Annotated[str, Form()],
    file: Annotated[UploadFile, File()],
    x_deploy_token: Annotated[str | None, Header(alias="X-Deploy-Token")] = None,
) -> ApiEnvelope[ArtifactUploadOut]:
    cfg = get_settings()
    configured_token = cfg.ML_ARTIFACT_SYNC_TOKEN
    if not configured_token:
        raise AppError(
            status_code=404,
            code="NOT_FOUND",
            message="ML artifact sync endpoint is disabled.",
        )
    if not x_deploy_token or not hmac.compare_digest(x_deploy_token, configured_token):
        raise AppError(
            status_code=401,
            code="UNAUTHORIZED",
            message="Invalid or missing X-Deploy-Token.",
        )

    cleaned_rel = relative_path.strip().replace("\\", "/").lstrip("/")
    if (
        not cleaned_rel
        or ".." in cleaned_rel.split("/")
        or not cleaned_rel.startswith(("weights/", "patchcore_artifacts/", "manifests/"))
    ):
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="relative_path must be scoped under weights/, patchcore_artifacts/, or manifests/.",
        )

    ai_root = cfg.AI_MODEL_ROOT.resolve()
    top_subdir = cleaned_rel.split("/", 1)[0]
    sub_root = (ai_root / top_subdir).resolve()
    dest = (ai_root / cleaned_rel).resolve()
    allowed_roots = (ai_root, sub_root)
    if not any(root == dest or root in dest.parents for root in allowed_roots):
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="Invalid destination path.",
        )

    raw_bytes = await file.read()
    actual_sha = hashlib.sha256(raw_bytes).hexdigest().lower()
    if actual_sha != expected_sha256.strip().lower():
        raise AppError(
            status_code=422,
            code="CHECKSUM_MISMATCH",
            message="Uploaded artifact SHA-256 checksum does not match expected_sha256.",
        )

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_dest = dest.with_suffix(dest.suffix + ".part")
    tmp_dest.write_bytes(raw_bytes)
    tmp_dest.replace(dest)
    reset_inference_orchestrator()

    return ApiEnvelope(
        data=ArtifactUploadOut(
            relative_path=cleaned_rel,
            size_bytes=len(raw_bytes),
            sha256=actual_sha,
        ),
        meta=ResponseMeta(request_id=request_id),
    )
