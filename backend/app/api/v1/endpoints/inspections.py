"""Inspection upload, async status polling, and paginated history endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    Query,
    UploadFile,
    status,
)

from app.api.deps import (
    CurrentContextDep,
    DBSession,
    PaginationDep,
    RequestIdDep,
    StorageDep,
)
from app.core.exceptions import AppError
from app.core.security import rate_limit_dependency
from app.models.enums import Decision, InspectionSource, InspectionStatus, ReviewState
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.schemas.inspection import (
    InspectionAcceptedData,
    InspectionDetailOut,
    InspectionListItemOut,
)
from app.services.inspections import service as inspection_service

router = APIRouter(prefix="/inspections", tags=["Inspections"])


def _parse_optional_uuid(raw: str | None, field_name: str) -> uuid.UUID | None:
    if raw is None or not raw.strip():
        return None
    try:
        return uuid.UUID(raw.strip())
    except ValueError as exc:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message=f"Field '{field_name}' must be a valid UUID.",
        ) from exc


def _parse_optional_datetime(raw: str | None, field_name: str) -> datetime | None:
    if raw is None or not raw.strip():
        return None
    cleaned = raw.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(cleaned)
    except ValueError as exc:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message=f"Field '{field_name}' must be a valid ISO 8601 timestamp.",
        ) from exc


@router.post(
    "",
    response_model=ApiEnvelope[InspectionAcceptedData],
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[
        Depends(
            rate_limit_dependency(
                "inspections", lambda cfg: cfg.RATE_LIMIT_INSPECTIONS_PER_MINUTE
            )
        )
    ],
    summary="Submit product image for async inspection (returns HTTP 202)",
)
async def create_inspection(
    background_tasks: BackgroundTasks,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
    product_id: Annotated[uuid.UUID, Form()],
    image: Annotated[UploadFile | None, File()] = None,
    batch_id: Annotated[str | None, Form()] = None,
    serial_number: Annotated[str | None, Form()] = None,
    barcode_value: Annotated[str | None, Form()] = None,
    production_line_id: Annotated[str | None, Form()] = None,
    camera_id: Annotated[str | None, Form()] = None,
    captured_at: Annotated[str | None, Form()] = None,
    source: Annotated[InspectionSource, Form()] = InspectionSource.UPLOAD,
    operator_note: Annotated[str | None, Form()] = None,
) -> ApiEnvelope[InspectionAcceptedData]:
    accepted = await inspection_service.submit_inspection(
        db,
        ctx=ctx,
        storage=storage,
        background_tasks=background_tasks,
        product_id=product_id,
        image=image,
        batch_id=_parse_optional_uuid(batch_id, "batch_id"),
        serial_number=serial_number,
        barcode_value=barcode_value,
        production_line_id=_parse_optional_uuid(production_line_id, "production_line_id"),
        camera_id=_parse_optional_uuid(camera_id, "camera_id"),
        captured_at=_parse_optional_datetime(captured_at, "captured_at"),
        source=source,
        operator_note=operator_note,
    )
    return ApiEnvelope(data=accepted, meta=ResponseMeta(request_id=request_id))


@router.get(
    "",
    response_model=ApiEnvelope[list[InspectionListItemOut]],
    summary="List paginated inspection history with filters",
)
async def list_inspections(
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    pagination: PaginationDep,
    request_id: RequestIdDep,
    date_from: Annotated[datetime | None, Query()] = None,
    date_to: Annotated[datetime | None, Query()] = None,
    product_id: Annotated[uuid.UUID | None, Query()] = None,
    batch_id: Annotated[uuid.UUID | None, Query()] = None,
    production_line_id: Annotated[uuid.UUID | None, Query()] = None,
    decision: Annotated[Decision | None, Query()] = None,
    inspection_status: Annotated[InspectionStatus | None, Query(alias="status")] = None,
    defect_type: Annotated[str | None, Query(max_length=128)] = None,
    review_state: Annotated[ReviewState | None, Query()] = None,
    serial_number: Annotated[str | None, Query(max_length=150)] = None,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> ApiEnvelope[list[InspectionListItemOut]]:
    items, page_meta = await inspection_service.list_inspections(
        db,
        ctx=ctx,
        storage=storage,
        page=pagination.page,
        page_size=pagination.page_size,
        date_from=date_from,
        date_to=date_to,
        product_id=product_id,
        batch_id=batch_id,
        production_line_id=production_line_id,
        decision=decision,
        status=inspection_status,
        defect_type=defect_type,
        review_state=review_state,
        serial_number=serial_number,
        search=search,
    )
    return ApiEnvelope(
        data=items,
        meta=ResponseMeta(request_id=request_id, pagination=page_meta),
    )


@router.get(
    "/{inspection_id}",
    response_model=ApiEnvelope[InspectionDetailOut],
    summary="Retrieve full inspection details, defects, score, and model summary",
)
async def get_inspection(
    inspection_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[InspectionDetailOut]:
    detail = await inspection_service.get_inspection_detail(
        db, ctx=ctx, inspection_id=inspection_id, storage=storage
    )
    return ApiEnvelope(data=detail, meta=ResponseMeta(request_id=request_id))
