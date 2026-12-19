"""Conveyor-belt video upload, tracking, inspection, and report endpoints."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, File, Form, UploadFile, status

from app.api.deps import (
    CurrentContextDep,
    DBSession,
    PaginationDep,
    RequestIdDep,
    StorageDep,
)
from app.core.exceptions import AppError
from app.schemas.common import ApiEnvelope, ResponseMeta, build_pagination_meta
from app.schemas.video import (
    TrackedProductOut,
    VideoInspectionDetailOut,
    VideoInspectionSummaryOut,
    VideoReportOut,
    VideoStartOut,
    VideoUploadOut,
)
from app.services.video import service as video_service

router = APIRouter(prefix="/videos", tags=["Video Inspections"])


def _parse_optional_uuid(raw: str | None, field: str) -> uuid.UUID | None:
    if raw is None or not raw.strip():
        return None
    try:
        return uuid.UUID(raw.strip())
    except ValueError as exc:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message=f"Field '{field}' must be a valid UUID.",
        ) from exc


@router.post(
    "",
    response_model=ApiEnvelope[VideoUploadOut],
    status_code=status.HTTP_201_CREATED,
    summary="Upload a conveyor-belt video (MP4, AVI, MOV) for product inspection",
)
async def upload_video(
    background_tasks: BackgroundTasks,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
    video: Annotated[UploadFile, File()],
    product_family: Annotated[str, Form()] = "electronic_pcbs",
    product_profile: Annotated[str | None, Form()] = None,
    camera_view: Annotated[str | None, Form()] = None,
    product_id: Annotated[str | None, Form()] = None,
    batch_id: Annotated[str | None, Form()] = None,
    sample_fps: Annotated[float, Form()] = 3.0,
    auto_start: Annotated[bool, Form()] = False,
) -> ApiEnvelope[VideoUploadOut]:
    data = await video_service.upload_video(
        db,
        ctx=ctx,
        storage=storage,
        background_tasks=background_tasks,
        video_file=video,
        product_family=product_family,
        product_profile=product_profile,
        camera_view=camera_view,
        product_id=_parse_optional_uuid(product_id, "product_id"),
        batch_id=_parse_optional_uuid(batch_id, "batch_id"),
        sample_fps=sample_fps,
        auto_start=auto_start,
    )
    return ApiEnvelope(data=data, meta=ResponseMeta(request_id=request_id))


@router.post(
    "/{video_id}/start",
    response_model=ApiEnvelope[VideoStartOut],
    status_code=status.HTTP_202_ACCEPTED,
    summary="Start or queue background processing for an uploaded conveyor-belt video",
)
def start_video(
    video_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[VideoStartOut]:
    data = video_service.start_video_processing(
        db, ctx=ctx, storage=storage, background_tasks=background_tasks, video_id=video_id
    )
    return ApiEnvelope(data=data, meta=ResponseMeta(request_id=request_id))


@router.get(
    "",
    response_model=ApiEnvelope[list[VideoInspectionSummaryOut]],
    summary="List uploaded conveyor-belt video inspection jobs",
)
async def list_videos(
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    pagination: PaginationDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[list[VideoInspectionSummaryOut]]:
    items, total = await video_service.list_videos(
        db, ctx=ctx, storage=storage, offset=pagination.offset, limit=pagination.page_size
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


@router.get(
    "/{video_id}",
    response_model=ApiEnvelope[VideoInspectionDetailOut],
    summary="Get video processing status, progress, summary statistics, and tracked product results",
)
async def get_video(
    video_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[VideoInspectionDetailOut]:
    data = await video_service.get_video_detail(
        db, ctx=ctx, storage=storage, video_id=video_id
    )
    return ApiEnvelope(data=data, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/{video_id}/products",
    response_model=ApiEnvelope[list[TrackedProductOut]],
    summary="List all tracked products detected in a conveyor-belt video",
)
async def list_video_products(
    video_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[list[TrackedProductOut]]:
    items = await video_service.list_video_products(
        db, ctx=ctx, storage=storage, video_id=video_id
    )
    return ApiEnvelope(data=items, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/{video_id}/products/{tracking_label}",
    response_model=ApiEnvelope[TrackedProductOut],
    summary="Retrieve a single tracked product inspection result and evidence URLs",
)
async def get_video_product(
    video_id: uuid.UUID,
    tracking_label: str,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[TrackedProductOut]:
    item = await video_service.get_video_product_detail(
        db, ctx=ctx, storage=storage, video_id=video_id, tracking_label=tracking_label
    )
    return ApiEnvelope(data=item, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/{video_id}/report",
    response_model=ApiEnvelope[VideoReportOut],
    summary="Retrieve video-level inspection summary and signed PDF report download URL",
)
async def get_video_report(
    video_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[VideoReportOut]:
    data = await video_service.get_video_report(
        db, ctx=ctx, storage=storage, video_id=video_id
    )
    return ApiEnvelope(data=data, meta=ResponseMeta(request_id=request_id))
