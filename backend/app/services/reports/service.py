"""Business logic for Report creation (202 Accepted) and signed download retrieval."""

from __future__ import annotations

import uuid

from fastapi import BackgroundTasks
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import CurrentContext, ensure_demo_scope_rows
from app.models.report import Report
from app.repositories import inspection_repo
from app.schemas.report import (
    ReportAcceptedData,
    ReportCreateRequest,
    ReportMetadataOut,
    ReportOut,
)
from app.services.storage import StorageBackend
from app.workers.report_worker import process_report_job


def create_report(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    background_tasks: BackgroundTasks,
    payload: ReportCreateRequest,
) -> ReportAcceptedData:
    """Validate report_type combination, persist Report metadata, and queue PDF builder."""
    if payload.report_type == "inspection":
        if payload.inspection_id is None:
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="inspection_id is required when report_type is 'inspection'.",
            )
        inspection = inspection_repo.get_inspection(
            db, factory_id=ctx.factory_id, inspection_id=payload.inspection_id
        )
        if inspection is None:
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Referenced inspection_id was not found in this factory.",
            )
        normalized_filters: dict[str, object] = {}
    else:
        if payload.inspection_id is not None:
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="inspection_id must be null when report_type is 'summary'.",
            )
        if payload.filters is None:
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="filters object is required when report_type is 'summary'.",
            )
        normalized_filters = payload.filters.model_dump(mode="json", exclude_none=True)

    ensure_demo_scope_rows(db, ctx)
    report = Report(
        factory_id=ctx.factory_id,
        requested_by=ctx.user_id,
        report_type=payload.report_type,
        inspection_id=payload.inspection_id,
        filters=normalized_filters,
        status="queued",
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    settings = get_settings()
    background_tasks.add_task(process_report_job, report.id, storage=storage)
    return ReportAcceptedData(
        report_id=report.id,
        status=report.status,
        status_url=f"{settings.API_V1_PREFIX}/reports/{report.id}",
    )


async def get_report(
    db: Session,
    *,
    ctx: CurrentContext,
    report_id: uuid.UUID,
    storage: StorageBackend,
) -> ReportOut:
    """Retrieve report status and signed download URL only when completed."""
    report = db.scalar(
        select(Report).where(
            Report.id == report_id,
            Report.factory_id == ctx.factory_id,
        )
    )
    if report is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Report record not found.",
        )

    download_url: str | None = None
    if report.status == "completed" and report.storage_key:
        download_url = await run_in_threadpool(storage.get_signed_url, report.storage_key)

    return ReportOut(
        report_id=report.id,
        report_type=report.report_type,
        inspection_id=report.inspection_id,
        status=report.status,
        filters=dict(report.filters or {}),
        error_message=report.error_message,
        created_at=report.created_at,
        completed_at=report.completed_at,
        download_url=download_url,
    )


def get_report_metadata(
    db: Session,
    *,
    ctx: CurrentContext,
    report_id: uuid.UUID,
) -> ReportMetadataOut:
    """Retrieve report metadata and non-sensitive artifact facts scoped to the factory."""
    report = db.scalar(
        select(Report).where(
            Report.id == report_id,
            Report.factory_id == ctx.factory_id,
        )
    )
    if report is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Report record not found.",
        )
    artifact_metadata: dict[str, object] | None = None
    raw = dict(report.report_metadata or {})
    if raw:
        allowed_keys = (
            "provider",
            "bucket",
            "content_type",
            "size_bytes",
            "sha256",
            "created_at",
            "inspection_id",
        )
        artifact_metadata = {key: raw[key] for key in allowed_keys if key in raw}
    return ReportMetadataOut(
        report_id=report.id,
        report_type=report.report_type,
        inspection_id=report.inspection_id,
        status=report.status,
        filters=dict(report.filters or {}),
        error_message=report.error_message,
        created_at=report.created_at,
        completed_at=report.completed_at,
        download_available=bool(report.status == "completed" and report.storage_key),
        artifact_metadata=artifact_metadata,
    )


async def list_reports(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    offset: int,
    limit: int,
    report_type: str | None = None,
    status_filter: str | None = None,
) -> tuple[list[ReportOut], int]:
    """Return paginated reports scoped to the current factory with optional filters."""
    conditions = [Report.factory_id == ctx.factory_id]
    if report_type:
        conditions.append(Report.report_type == report_type)
    if status_filter:
        conditions.append(Report.status == status_filter)

    total = db.scalar(select(func.count(Report.id)).where(*conditions)) or 0
    rows = db.scalars(
        select(Report)
        .where(*conditions)
        .order_by(Report.created_at.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    items: list[ReportOut] = []
    for report in rows:
        download_url: str | None = None
        if report.status == "completed" and report.storage_key:
            download_url = await run_in_threadpool(storage.get_signed_url, report.storage_key)
        items.append(
            ReportOut(
                report_id=report.id,
                report_type=report.report_type,
                inspection_id=report.inspection_id,
                status=report.status,
                filters=dict(report.filters or {}),
                error_message=report.error_message,
                created_at=report.created_at,
                completed_at=report.completed_at,
                download_url=download_url,
            )
        )
    return items, int(total)
