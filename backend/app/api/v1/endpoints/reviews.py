"""Human-in-the-loop review endpoints preserving immutable AI records."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import (
    CurrentContextDep,
    DBSession,
    PaginationDep,
    RequestIdDep,
    ReviewerContextDep,
    SupervisorContextDep,
)
from app.models.enums import ReviewState
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.schemas.review import (
    FeedbackDatasetItemOut,
    InspectionReviewCreate,
    InspectionReviewOut,
)
from app.services.review import service as review_service

router = APIRouter(prefix="/inspections", tags=["Human Review"])
feedback_router = APIRouter(prefix="/feedback-dataset", tags=["Feedback Dataset"])


@router.post(
    "/{inspection_id}/review",
    response_model=ApiEnvelope[InspectionReviewOut],
    summary="Submit human-in-the-loop review without altering raw AI predictions",
)
def submit_review(
    inspection_id: uuid.UUID,
    payload: InspectionReviewCreate,
    db: DBSession,
    ctx: ReviewerContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[InspectionReviewOut]:
    created = review_service.submit_review(
        db, ctx=ctx, inspection_id=inspection_id, payload=payload
    )
    return ApiEnvelope(data=created, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/{inspection_id}/reviews",
    response_model=ApiEnvelope[list[InspectionReviewOut]],
    summary="List chronological human review audit history for an inspection",
)
def list_inspection_reviews(
    inspection_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[list[InspectionReviewOut]]:
    history = review_service.list_inspection_reviews(
        db, ctx=ctx, inspection_id=inspection_id
    )
    return ApiEnvelope(data=history, meta=ResponseMeta(request_id=request_id))


@feedback_router.get(
    "",
    response_model=ApiEnvelope[list[FeedbackDatasetItemOut]],
    summary="List reviewed human-feedback dataset items queued for offline training",
)
def list_feedback_dataset(
    db: DBSession,
    ctx: SupervisorContextDep,
    pagination: PaginationDep,
    request_id: RequestIdDep,
    label_status: Annotated[ReviewState | None, Query()] = None,
    included_in_training: Annotated[bool | None, Query()] = None,
) -> ApiEnvelope[list[FeedbackDatasetItemOut]]:
    items, page_meta = review_service.list_feedback_dataset_items(
        db,
        ctx=ctx,
        page=pagination.page,
        page_size=pagination.page_size,
        label_status=label_status,
        included_in_training=included_in_training,
    )
    return ApiEnvelope(
        data=items,
        meta=ResponseMeta(request_id=request_id, pagination=page_meta),
    )
