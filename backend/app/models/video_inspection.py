"""VideoInspection and TrackedProduct ORM models for conveyor-belt video inspections."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum as SAEnum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now
from app.models.enums import Decision, Severity, VideoJobStatus


def _values(enum_cls: type) -> list[str]:
    return [member.value for member in enum_cls]


class VideoInspection(Base):
    """Uploaded conveyor-belt video job, metadata, progress, and summary."""

    __tablename__ = "video_inspections"
    __table_args__ = (
        CheckConstraint(
            "progress_percent >= 0 AND progress_percent <= 100",
            name="ck_video_inspections_progress_range",
        ),
        Index("ix_video_inspections_factory_created", "factory_id", "created_at"),
        Index("ix_video_inspections_factory_status", "factory_id", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    factory_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="SET NULL"), nullable=True
    )
    batch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("batches.id", ondelete="SET NULL"), nullable=True
    )
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    product_family: Mapped[str] = mapped_column(String(64), nullable=False, default="electronic_pcbs")

    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    storage_provider: Mapped[str] = mapped_column(String(32), nullable=False, default="local")
    storage_bucket: Mapped[str] = mapped_column(
        String(120), nullable=False, default="inspection-videos"
    )
    storage_key: Mapped[str] = mapped_column(String(500), nullable=False)

    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    fps: Mapped[float | None] = mapped_column(Float, nullable=True)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_frames: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sampled_frames: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    frames_inspected: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    status: Mapped[VideoJobStatus] = mapped_column(
        SAEnum(VideoJobStatus, values_callable=_values, native_enum=False, length=32),
        nullable=False,
        default=VideoJobStatus.UPLOADED,
    )
    progress_percent: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)

    total_products_detected: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    passed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    manual_review_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    tracking_failures_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    summary_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    report_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("reports.id", ondelete="SET NULL"), nullable=True
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    tracked_products: Mapped[list[TrackedProduct]] = relationship(
        back_populates="video_inspection",
        cascade="all, delete-orphan",
        order_by="TrackedProduct.tracking_label",
    )


class TrackedProduct(Base):
    """Individual unique product tracked across conveyor-belt video frames and inspected."""

    __tablename__ = "tracked_products"
    __table_args__ = (
        UniqueConstraint(
            "video_inspection_id",
            "tracking_label",
            name="uq_tracked_products_video_label",
        ),
        Index("ix_tracked_products_video_id", "video_inspection_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    video_inspection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("video_inspections.id", ondelete="CASCADE"), nullable=False
    )
    tracking_label: Mapped[str] = mapped_column(String(64), nullable=False)
    inspection_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inspections.id", ondelete="SET NULL"), nullable=True
    )

    first_timestamp_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    last_timestamp_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    best_frame_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    best_timestamp_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    best_frame_sharpness: Mapped[float | None] = mapped_column(Float, nullable=True)

    bbox: Mapped[dict[str, float] | None] = mapped_column(JSONB, nullable=True)
    product_family: Mapped[str] = mapped_column(String(64), nullable=False)
    detection_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    tracking_status: Mapped[str] = mapped_column(String(32), nullable=False, default="tracked")

    crop_storage_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    annotated_storage_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    heatmap_storage_key: Mapped[str | None] = mapped_column(String(500), nullable=True)

    quality_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    anomaly_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    decision: Mapped[Decision] = mapped_column(
        SAEnum(Decision, values_callable=_values, native_enum=False, length=32),
        nullable=False,
        default=Decision.MANUAL_REVIEW,
    )
    severity: Mapped[Severity | None] = mapped_column(
        SAEnum(Severity, values_callable=_values, native_enum=False, length=16),
        nullable=True,
    )
    explanation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    scoring_breakdown: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    model_info: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    video_inspection: Mapped[VideoInspection] = relationship(back_populates="tracked_products")
