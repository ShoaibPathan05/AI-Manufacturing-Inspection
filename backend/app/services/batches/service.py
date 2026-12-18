"""Business logic for Production Batch creation and listing (OQ-02 & OQ-03)."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.security import CurrentContext, ensure_demo_scope_rows
from app.models.batch import Batch
from app.repositories import batch_repo, product_repo
from app.schemas.batch import BatchCreate, BatchOut
from app.schemas.common import PaginationMeta


def _to_batch_out(batch: Batch, *, product_code: str | None = None, product_name: str | None = None) -> BatchOut:
    return BatchOut(
        batch_id=batch.id,
        factory_id=batch.factory_id,
        product_id=batch.product_id,
        product_code=product_code or (batch.product.product_code if batch.product else None),
        product_name=product_name or (batch.product.name if batch.product else None),
        batch_code=batch.batch_code,
        production_line_id=batch.production_line_id,
        planned_quantity=batch.planned_quantity,
        status=batch.status,
        started_at=batch.started_at,
        completed_at=batch.completed_at,
        created_at=batch.created_at,
    )


def list_batches(
    db: Session,
    *,
    ctx: CurrentContext,
    page: int,
    page_size: int,
    product_id: uuid.UUID | None = None,
    production_line_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    search: str | None = None,
) -> tuple[list[BatchOut], PaginationMeta]:
    """List paginated production batches inside factory scope."""
    rows, meta = batch_repo.list_batches(
        db,
        factory_id=ctx.factory_id,
        page=page,
        page_size=page_size,
        product_id=product_id,
        production_line_id=production_line_id,
        status=status,
        date_from=date_from,
        date_to=date_to,
        search=search,
    )
    return [_to_batch_out(row) for row in rows], meta


def create_batch(
    db: Session,
    *,
    ctx: CurrentContext,
    payload: BatchCreate,
) -> BatchOut:
    """Create a production batch linked to an existing factory product."""
    ensure_demo_scope_rows(db, ctx)

    product = product_repo.get_product(
        db, factory_id=ctx.factory_id, product_id=payload.product_id
    )
    if product is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Linked product_id was not found in this factory.",
        )

    if payload.production_line_id is not None:
        line = batch_repo.get_production_line(
            db, factory_id=ctx.factory_id, production_line_id=payload.production_line_id
        )
        if line is None:
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Referenced production_line_id was not found in this factory.",
            )

    existing = batch_repo.get_batch_by_code(
        db, factory_id=ctx.factory_id, batch_code=payload.batch_code
    )
    if existing is not None:
        raise AppError(
            status_code=409,
            code="CONFLICT",
            message=f"Batch code '{payload.batch_code}' already exists in this factory.",
        )

    try:
        batch = batch_repo.create_batch(
            db,
            factory_id=ctx.factory_id,
            product_id=payload.product_id,
            batch_code=payload.batch_code,
            production_line_id=payload.production_line_id,
            planned_quantity=payload.planned_quantity,
            status=payload.status,
            started_at=payload.started_at,
            completed_at=payload.completed_at,
        )
        db.commit()
        db.refresh(batch)
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            status_code=409,
            code="CONFLICT",
            message=f"Batch code '{payload.batch_code}' conflicts with an existing batch.",
        ) from exc

    return _to_batch_out(batch, product_code=product.product_code, product_name=product.name)
