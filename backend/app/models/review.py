"""Human-in-the-loop InspectionReview and FeedbackDatasetItem ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Enum as SAEnum, ForeignKey, Index, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now
from app.models.enums import ReviewAction, ReviewState, Severity

if TYPE_CHECKING:
    from app.models.inspection import Inspection


def _values(enum_cls) -> list[str]:
    return [item.value for item in enum_cls]


class InspectionReview(Base):
    """Immutable human review audit entry linked to an inspection."""

    __tablename__ = "inspection_reviews"
    __table_args__ = (
        Index("ix_inspection_reviews_inspection_id", "inspection_id"),
        Index("ix_inspection_reviews_defect_id", "defect_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    inspection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inspections.id", ondelete="CASCADE"), nullable=False
    )
    defect_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("defects.id", ondelete="SET NULL"), nullable=True
    )
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    action: Mapped[ReviewAction] = mapped_column(
        SAEnum(ReviewAction, values_callable=_values, native_enum=False, length=32),
        nullable=False,
    )
    previous_defect_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    previous_severity: Mapped[str | None] = mapped_column(String(32), nullable=True)
    previous_decision: Mapped[str | None] = mapped_column(String(32), nullable=True)
    corrected_defect_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    corrected_severity: Mapped[Severity | None] = mapped_column(
        SAEnum(Severity, values_callable=_values, native_enum=False, length=32),
        nullable=True,
    )
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    inspection: Mapped[Inspection] = relationship(back_populates="reviews")
    feedback_items: Mapped[list[FeedbackDatasetItem]] = relationship(
        back_populates="review", cascade="all, delete-orphan"
    )


class FeedbackDatasetItem(Base):
    """Curated feedback queue entry; never triggers automatic model retraining."""

    __tablename__ = "feedback_dataset_items"
    __table_args__ = (Index("ix_feedback_dataset_items_review_id", "review_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    review_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inspection_reviews.id", ondelete="CASCADE"), nullable=False
    )
    image_storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    label_status: Mapped[ReviewState] = mapped_column(
        SAEnum(ReviewState, values_callable=_values, native_enum=False, length=32),
        nullable=False,
        default=ReviewState.PENDING,
    )
    dataset_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    included_in_training: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    review: Mapped[InspectionReview] = relationship(back_populates="feedback_items")
