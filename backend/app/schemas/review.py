"""Pydantic v2 schemas for Human-in-the-Loop Reviews and Feedback Queue items."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from app.models.enums import ReviewAction, ReviewState, Severity


class InspectionReviewCreate(BaseModel):
    """Request body for POST /api/v1/inspections/{inspection_id}/review."""

    action: ReviewAction
    defect_id: uuid.UUID | None = None
    corrected_defect_type: str | None = Field(default=None, min_length=1, max_length=128)
    corrected_severity: Severity | None = None
    reason: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def validate_action_requirements(self) -> InspectionReviewCreate:
        if self.corrected_defect_type is not None:
            self.corrected_defect_type = self.corrected_defect_type.strip()
            if not self.corrected_defect_type:
                raise ValueError("corrected_defect_type must not be blank.")
        if self.reason is not None:
            self.reason = self.reason.strip() or None

        if self.action == ReviewAction.CORRECT_DEFECT_TYPE and not self.corrected_defect_type:
            raise ValueError("corrected_defect_type is required when action is 'correct_defect_type'.")
        if self.action == ReviewAction.CHANGE_SEVERITY and self.corrected_severity is None:
            raise ValueError("corrected_severity is required when action is 'change_severity'.")
        if self.action in {ReviewAction.ACCEPT_WITH_REASON, ReviewAction.FALSE_POSITIVE} and not self.reason:
            raise ValueError(f"reason is required when action is '{self.action.value}'.")
        return self


class InspectionReviewOut(BaseModel):
    """Immutable human review audit entry."""

    review_id: uuid.UUID
    inspection_id: uuid.UUID
    defect_id: uuid.UUID | None = None
    reviewer_id: uuid.UUID | None = None
    action: ReviewAction
    previous_defect_type: str | None = None
    previous_severity: str | None = None
    previous_decision: str | None = None
    corrected_defect_type: str | None = None
    corrected_severity: Severity | None = None
    reason: str | None = None
    review_state: ReviewState
    feedback_item_id: uuid.UUID | None = None
    included_in_training: bool = False
    created_at: datetime


class FeedbackDatasetItemOut(BaseModel):
    """Reviewed human-feedback item queued for offline curated training."""

    feedback_item_id: uuid.UUID
    review_id: uuid.UUID
    inspection_id: uuid.UUID
    product_id: uuid.UUID
    review_state: ReviewState
    action: ReviewAction
    previous_defect_type: str | None = None
    corrected_defect_type: str | None = None
    previous_severity: str | None = None
    corrected_severity: Severity | None = None
    reason: str | None = None
    image_storage_key: str
    dataset_version: str | None = None
    included_in_training: bool
    created_at: datetime
