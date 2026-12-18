"""Database repository for factory-scoped Batch queries."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.batch import Batch
from app.models.line_machine import ProductionLine
from app.repositories.common import paginate_scalars
from app.schemas.common import PaginationMeta


def list_batches(
    db: Session,
    *,
    factory_id: uuid.UUID,
    page: int,
    page_size: int,
    product_id: uuid.UUID | None = None,
    production_line_id: uuid.UUID | None = None,
    status: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    search: str | None = None,
) -> tuple[list[Batch], PaginationMeta]:
    """List batches within factory scope with optional filters."""
    stmt = select(Batch).options(selectinload(Batch.product)).where(Batch.factory_id == factory_id)
    if product_id is not None:
        stmt = stmt.where(Batch.product_id == product_id)
    if production_line_id is not None:
        stmt = stmt.where(Batch.production_line_id == production_line_id)
    if status:
        stmt = stmt.where(Batch.status == status.strip().lower())
    if date_from is not None:
        stmt = stmt.where(Batch.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Batch.created_at <= date_to)
    if search:
        stmt = stmt.where(Batch.batch_code.ilike(f"%{search.strip()}%"))

    stmt = stmt.order_by(Batch.created_at.desc(), Batch.id.asc())
    return paginate_scalars(db, stmt, page=page, page_size=page_size)


def get_batch(
    db: Session,
    *,
    factory_id: uuid.UUID,
    batch_id: uuid.UUID,
) -> Batch | None:
    """Fetch a single batch inside the factory scope."""
    return db.scalar(select(Batch).where(Batch.id == batch_id, Batch.factory_id == factory_id))


def get_batch_by_code(
    db: Session,
    *,
    factory_id: uuid.UUID,
    batch_code: str,
) -> Batch | None:
    """Check whether batch_code already exists in factory scope."""
    return db.scalar(
        select(Batch).where(Batch.factory_id == factory_id, Batch.batch_code == batch_code)
    )


def get_production_line(
    db: Session,
    *,
    factory_id: uuid.UUID,
    production_line_id: uuid.UUID,
) -> ProductionLine | None:
    """Validate optional production_line_id belongs to current factory scope (OQ-03)."""
    return db.scalar(
        select(ProductionLine).where(
            ProductionLine.id == production_line_id,
            ProductionLine.factory_id == factory_id,
        )
    )


def create_batch(
    db: Session,
    *,
    factory_id: uuid.UUID,
    product_id: uuid.UUID,
    batch_code: str,
    production_line_id: uuid.UUID | None,
    planned_quantity: int | None,
    status: str,
    started_at: datetime | None,
    completed_at: datetime | None,
) -> Batch:
    """Insert a new Batch row."""
    batch = Batch(
        factory_id=factory_id,
        product_id=product_id,
        batch_code=batch_code,
        production_line_id=production_line_id,
        planned_quantity=planned_quantity,
        status=status,
        started_at=started_at,
        completed_at=completed_at,
    )
    db.add(batch)
    db.flush()
    return batch
