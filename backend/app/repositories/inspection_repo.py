"""Repository for factory-scoped Inspection, Defect, ModelRun, and Review queries."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.enums import Decision, InspectionStatus, ReviewState
from app.models.inspection import Defect, Inspection
from app.models.line_machine import Camera
from app.models.review import InspectionReview
from app.repositories.common import paginate_scalars
from app.schemas.common import PaginationMeta


def get_camera_in_factory(
    db: Session,
    *,
    factory_id: uuid.UUID,
    camera_id: uuid.UUID,
) -> Camera | None:
    """Validate optional camera_id belongs to a ProductionLine inside factory scope."""
    stmt = (
        select(Camera)
        .join(Camera.production_line)
        .where(
            Camera.id == camera_id,
            Camera.production_line.has(factory_id=factory_id),
        )
    )
    return db.scalar(stmt)


def get_inspection(
    db: Session,
    *,
    factory_id: uuid.UUID,
    inspection_id: uuid.UUID,
    with_details: bool = False,
) -> Inspection | None:
    """Fetch a single inspection inside factory scope."""
    stmt = select(Inspection).where(
        Inspection.id == inspection_id,
        Inspection.factory_id == factory_id,
    )
    if with_details:
        stmt = stmt.options(
            selectinload(Inspection.product),
            selectinload(Inspection.defects),
            selectinload(Inspection.model_runs),
            selectinload(Inspection.reviews).selectinload(InspectionReview.feedback_items),
        )
    return db.scalar(stmt)


def get_inspection_by_id_for_worker(db: Session, inspection_id: uuid.UUID) -> Inspection | None:
    """Fetch inspection and linked product/rules inside background worker."""
    stmt = (
        select(Inspection)
        .options(
            selectinload(Inspection.product),
            selectinload(Inspection.model_runs),
            selectinload(Inspection.defects),
        )
        .where(Inspection.id == inspection_id)
    )
    return db.scalar(stmt)


def list_inspections(
    db: Session,
    *,
    factory_id: uuid.UUID,
    page: int,
    page_size: int,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    product_id: uuid.UUID | None = None,
    batch_id: uuid.UUID | None = None,
    production_line_id: uuid.UUID | None = None,
    decision: Decision | None = None,
    status: InspectionStatus | None = None,
    defect_type: str | None = None,
    review_state: ReviewState | None = None,
    serial_number: str | None = None,
    search: str | None = None,
) -> tuple[list[Inspection], PaginationMeta]:
    """List paginated inspections matching contract filter parameters."""
    stmt = (
        select(Inspection)
        .options(
            selectinload(Inspection.product),
            selectinload(Inspection.defects),
        )
        .where(Inspection.factory_id == factory_id)
    )

    if date_from is not None:
        stmt = stmt.where(Inspection.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Inspection.created_at <= date_to)
    if product_id is not None:
        stmt = stmt.where(Inspection.product_id == product_id)
    if batch_id is not None:
        stmt = stmt.where(Inspection.batch_id == batch_id)
    if production_line_id is not None:
        stmt = stmt.where(Inspection.production_line_id == production_line_id)
    if decision is not None:
        stmt = stmt.where(Inspection.decision == decision)
    if status is not None:
        stmt = stmt.where(Inspection.status == status)
    if review_state is not None:
        stmt = stmt.where(Inspection.review_state == review_state)
    if serial_number:
        stmt = stmt.where(Inspection.serial_number == serial_number.strip())
    if defect_type:
        norm = defect_type.strip()
        stmt = stmt.where(
            exists(
                select(Defect.id).where(
                    Defect.inspection_id == Inspection.id,
                    Defect.defect_type.ilike(norm),
                )
            )
        )
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Inspection.serial_number.ilike(pattern),
                Inspection.barcode_value.ilike(pattern),
                Inspection.operator_note.ilike(pattern),
            )
        )

    stmt = stmt.order_by(Inspection.created_at.desc(), Inspection.id.asc())
    return paginate_scalars(db, stmt, page=page, page_size=page_size)


def list_reviews_for_inspection(
    db: Session,
    *,
    inspection_id: uuid.UUID,
) -> list[InspectionReview]:
    """List review audit entries for a single inspection in chronological order."""
    stmt = (
        select(InspectionReview)
        .options(selectinload(InspectionReview.feedback_items))
        .where(InspectionReview.inspection_id == inspection_id)
        .order_by(InspectionReview.created_at.asc(), InspectionReview.id.asc())
    )
    return list(db.scalars(stmt).all())
