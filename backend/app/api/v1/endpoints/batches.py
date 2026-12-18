"""Production Batch REST endpoints (BE-09 & OQ-02: GET/POST only)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import (
    CurrentContextDep,
    DBSession,
    PaginationDep,
    RequestIdDep,
)
from app.schemas.batch import BatchCreate, BatchOut
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.services.batches import service as batch_service

router = APIRouter(prefix="/batches", tags=["Batches"])


@router.get(
    "",
    response_model=ApiEnvelope[list[BatchOut]],
    summary="List paginated production batches",
)
def list_batches(
    db: DBSession,
    ctx: CurrentContextDep,
    pagination: PaginationDep,
    request_id: RequestIdDep,
    product_id: Annotated[uuid.UUID | None, Query()] = None,
    production_line_id: Annotated[uuid.UUID | None, Query()] = None,
    batch_status: Annotated[str | None, Query(alias="status", max_length=50)] = None,
    date_from: Annotated[datetime | None, Query()] = None,
    date_to: Annotated[datetime | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=120)] = None,
) -> ApiEnvelope[list[BatchOut]]:
    items, page_meta = batch_service.list_batches(
        db,
        ctx=ctx,
        page=pagination.page,
        page_size=pagination.page_size,
        product_id=product_id,
        production_line_id=production_line_id,
        status=batch_status,
        date_from=date_from,
        date_to=date_to,
        search=search,
    )
    return ApiEnvelope(
        data=items,
        meta=ResponseMeta(request_id=request_id, pagination=page_meta),
    )


@router.post(
    "",
    response_model=ApiEnvelope[BatchOut],
    status_code=status.HTTP_201_CREATED,
    summary="Create a production batch linked to a product",
)
def create_batch(
    payload: BatchCreate,
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[BatchOut]:
    created = batch_service.create_batch(db, ctx=ctx, payload=payload)
    return ApiEnvelope(data=created, meta=ResponseMeta(request_id=request_id))
