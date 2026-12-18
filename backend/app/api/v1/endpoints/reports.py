"""PDF Report generation and status endpoints (OQ-04 & BE-21)."""

from __future__ import annotations

from typing import Annotated
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status

from app.api.deps import (
    CurrentContextDep,
    DBSession,
    PaginationDep,
    RequestIdDep,
    StorageDep,
)
from app.core.security import rate_limit_dependency
from app.schemas.common import ApiEnvelope, ResponseMeta, build_pagination_meta
from app.schemas.report import (
    ReportAcceptedData,
    ReportCreateRequest,
    ReportMetadataOut,
    ReportOut,
)
from app.services.reports import service as report_service

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.get(
    "",
    response_model=ApiEnvelope[list[ReportOut]],
    summary="List paginated inspection and summary reports for the current factory",
)
async def list_reports(
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    pagination: PaginationDep,
    request_id: RequestIdDep,
    report_type: Annotated[str | None, Query(pattern="^(inspection|summary)$")] = None,
    status_filter: Annotated[
        str | None, Query(alias="status", pattern="^(queued|processing|completed|failed)$")
    ] = None,
) -> ApiEnvelope[list[ReportOut]]:
    items, total = await report_service.list_reports(
        db,
        ctx=ctx,
        storage=storage,
        offset=pagination.offset,
        limit=pagination.page_size,
        report_type=report_type,
        status_filter=status_filter,
    )
    return ApiEnvelope(
        data=items,
        meta=ResponseMeta(
            request_id=request_id,
            pagination=build_pagination_meta(
                page=pagination.page,
                page_size=pagination.page_size,
                total=total,
            ),
        ),
    )


@router.post(
    "",
    response_model=ApiEnvelope[ReportAcceptedData],
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[
        Depends(
            rate_limit_dependency("reports", lambda cfg: cfg.RATE_LIMIT_REPORTS_PER_MINUTE)
        )
    ],
    summary="Queue ReportLab PDF inspection or summary report generation",
)
def create_report(
    payload: ReportCreateRequest,
    background_tasks: BackgroundTasks,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[ReportAcceptedData]:
    accepted = report_service.create_report(
        db, ctx=ctx, storage=storage, background_tasks=background_tasks, payload=payload
    )
    return ApiEnvelope(data=accepted, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/{report_id}/metadata",
    response_model=ApiEnvelope[ReportMetadataOut],
    summary="Retrieve report metadata and artifact facts without downloading the PDF",
)
def get_report_metadata(
    report_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[ReportMetadataOut]:
    metadata = report_service.get_report_metadata(db, ctx=ctx, report_id=report_id)
    return ApiEnvelope(data=metadata, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/{report_id}",
    response_model=ApiEnvelope[ReportOut],
    summary="Check PDF report status and obtain signed download URL when ready",
)
async def get_report(
    report_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[ReportOut]:
    report = await report_service.get_report(
        db, ctx=ctx, report_id=report_id, storage=storage
    )
    return ApiEnvelope(data=report, meta=ResponseMeta(request_id=request_id))
