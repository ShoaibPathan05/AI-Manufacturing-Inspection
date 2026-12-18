"""Human-in-the-loop review service preserving raw AI predictions and queueing feedback."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.security import CurrentContext, ensure_demo_scope_rows
from app.models.enums import InspectionStatus, ReviewAction, ReviewState
from app.models.inspection import Defect, Inspection
from app.models.review import FeedbackDatasetItem, InspectionReview
from app.repositories import inspection_repo
from app.repositories.common import paginate_scalars
from app.schemas.common import PaginationMeta
from app.schemas.review import (
    FeedbackDatasetItemOut,
    InspectionReviewCreate,
    InspectionReviewOut,
)

_ACTION_TO_STATE: dict[ReviewAction, ReviewState] = {
    ReviewAction.CONFIRM_DEFECT: ReviewState.CONFIRMED,
    ReviewAction.ACCEPT_WITH_REASON: ReviewState.CONFIRMED,
    ReviewAction.FALSE_POSITIVE: ReviewState.REJECTED,
    ReviewAction.CORRECT_DEFECT_TYPE: ReviewState.CORRECTED,
    ReviewAction.CHANGE_SEVERITY: ReviewState.CORRECTED,
}


def _to_review_out(row: InspectionReview, state: ReviewState) -> InspectionReviewOut:
    first_fb = row.feedback_items[0] if row.feedback_items else None
    return InspectionReviewOut(
        review_id=row.id,
        inspection_id=row.inspection_id,
        defect_id=row.defect_id,
        reviewer_id=row.reviewer_id,
        action=row.action,
        previous_defect_type=row.previous_defect_type,
        previous_severity=row.previous_severity,
        previous_decision=row.previous_decision,
        corrected_defect_type=row.corrected_defect_type,
        corrected_severity=row.corrected_severity,
        reason=row.reason,
        review_state=first_fb.label_status if first_fb is not None else state,
        feedback_item_id=first_fb.id if first_fb is not None else None,
        included_in_training=first_fb.included_in_training if first_fb is not None else False,
        created_at=row.created_at,
    )


def submit_review(
    db: Session,
    *,
    ctx: CurrentContext,
    inspection_id: uuid.UUID,
    payload: InspectionReviewCreate,
) -> InspectionReviewOut:
    """Append immutable review audit and feedback queue entry without mutating raw AI records."""
    ensure_demo_scope_rows(db, ctx)

    inspection = inspection_repo.get_inspection(
        db, factory_id=ctx.factory_id, inspection_id=inspection_id, with_details=False
    )
    if inspection is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Inspection record not found.",
        )
    if inspection.status != InspectionStatus.COMPLETED:
        raise AppError(
            status_code=400,
            code="VALIDATION_ERROR",
            message="Reviews can only be submitted once an inspection has completed.",
        )

    target_defect: Defect | None = None
    if payload.defect_id is not None:
        target_defect = db.scalar(
            select(Defect).where(
                Defect.id == payload.defect_id,
                Defect.inspection_id == inspection.id,
            )
        )
        if target_defect is None:
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Referenced defect_id does not belong to this inspection.",
            )

    new_state = _ACTION_TO_STATE[payload.action]
    review = InspectionReview(
        inspection_id=inspection.id,
        defect_id=target_defect.id if target_defect is not None else None,
        reviewer_id=ctx.user_id,
        action=payload.action,
        previous_defect_type=target_defect.defect_type if target_defect is not None else None,
        previous_severity=target_defect.severity.value if target_defect is not None else None,
        previous_decision=inspection.decision.value if inspection.decision is not None else None,
        corrected_defect_type=payload.corrected_defect_type,
        corrected_severity=payload.corrected_severity,
        reason=payload.reason,
    )
    db.add(review)
    db.flush()

    feedback = FeedbackDatasetItem(
        review_id=review.id,
        image_storage_key=inspection.image_storage_key,
        label_status=new_state,
        dataset_version=None,
        included_in_training=False,
    )
    db.add(feedback)

    inspection.review_state = new_state
    db.commit()
    db.refresh(review)
    db.refresh(feedback)
    review.feedback_items = [feedback]
    return _to_review_out(review, new_state)


def list_inspection_reviews(
    db: Session,
    *,
    ctx: CurrentContext,
    inspection_id: uuid.UUID,
) -> list[InspectionReviewOut]:
    """Return chronological audit history of reviews submitted for an inspection."""
    inspection = inspection_repo.get_inspection(
        db, factory_id=ctx.factory_id, inspection_id=inspection_id, with_details=False
    )
    if inspection is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Inspection record not found.",
        )

    rows = inspection_repo.list_reviews_for_inspection(db, inspection_id=inspection.id)
    return [_to_review_out(row, inspection.review_state) for row in rows]


def list_feedback_dataset_items(
    db: Session,
    *,
    ctx: CurrentContext,
    page: int,
    page_size: int,
    label_status: ReviewState | None = None,
    included_in_training: bool | None = None,
) -> tuple[list[FeedbackDatasetItemOut], PaginationMeta]:
    """List factory-scoped reviewed feedback items without triggering automatic training."""
    stmt = (
        select(FeedbackDatasetItem)
        .join(InspectionReview, FeedbackDatasetItem.review_id == InspectionReview.id)
        .join(Inspection, InspectionReview.inspection_id == Inspection.id)
        .where(Inspection.factory_id == ctx.factory_id)
    )
    if label_status is not None:
        stmt = stmt.where(FeedbackDatasetItem.label_status == label_status)
    if included_in_training is not None:
        stmt = stmt.where(FeedbackDatasetItem.included_in_training == included_in_training)
    stmt = stmt.order_by(InspectionReview.created_at.desc(), FeedbackDatasetItem.id.asc())

    rows, meta = paginate_scalars(db, stmt, page=page, page_size=page_size)
    out: list[FeedbackDatasetItemOut] = []
    for item in rows:
        rev = item.review
        insp = rev.inspection
        out.append(
            FeedbackDatasetItemOut(
                feedback_item_id=item.id,
                review_id=rev.id,
                inspection_id=insp.id,
                product_id=insp.product_id,
                review_state=item.label_status,
                action=rev.action,
                previous_defect_type=rev.previous_defect_type,
                corrected_defect_type=rev.corrected_defect_type,
                previous_severity=rev.previous_severity,
                corrected_severity=rev.corrected_severity,
                reason=rev.reason,
                image_storage_key=item.image_storage_key,
                dataset_version=item.dataset_version,
                included_in_training=item.included_in_training,
                created_at=rev.created_at,
            )
        )
    return out, meta
