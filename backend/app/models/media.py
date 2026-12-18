"""Inspection image, anomaly result, and storage metadata ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now

if TYPE_CHECKING:
    from app.models.inspection import Defect, Inspection


class InspectionImage(Base):
    """Stored image or generated artifact linked to an inspection."""

    __tablename__ = "inspection_images"
    __table_args__ = (
        UniqueConstraint(
            "inspection_id", "image_role", "storage_key", name="uq_inspection_images_role_key"
        ),
        CheckConstraint(
            "image_role IN ('original', 'annotated', 'heatmap', 'evidence', 'report')",
            name="image_role_allowed",
        ),
        CheckConstraint(
            "size_bytes IS NULL OR size_bytes >= 0", name="image_size_non_negative"
        ),
        Index("ix_inspection_images_inspection_id", "inspection_id"),
        Index("ix_inspection_images_image_role", "image_role"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    inspection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inspections.id", ondelete="CASCADE"), nullable=False
    )
    image_role: Mapped[str] = mapped_column(String(32), nullable=False, default="original")
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    storage_provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    storage_bucket: Mapped[str | None] = mapped_column(String(128), nullable=True)
    content_type: Mapped[str | None] = mapped_column(String(128), nullable=True)
    size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column("metadata", JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    inspection: Mapped[Inspection] = relationship(back_populates="images")


class AnomalyResult(Base):
    """Structured unknown-anomaly model result linked to an inspection (and optional defect)."""

    __tablename__ = "anomaly_results"
    __table_args__ = (
        CheckConstraint(
            "anomaly_score IS NULL OR (anomaly_score >= 0.0 AND anomaly_score <= 1.0)",
            name="anomaly_score_range",
        ),
        CheckConstraint(
            "anomaly_threshold IS NULL OR anomaly_threshold >= 0.0",
            name="anomaly_threshold_non_negative",
        ),
        Index("ix_anomaly_results_inspection_id", "inspection_id"),
        Index("ix_anomaly_results_defect_id", "defect_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    inspection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inspections.id", ondelete="CASCADE"), nullable=False
    )
    defect_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("defects.id", ondelete="SET NULL"), nullable=True
    )
    model_name: Mapped[str] = mapped_column(String(100), nullable=False, default="PatchCore")
    model_version: Mapped[str] = mapped_column(String(100), nullable=False)
    inference_status: Mapped[str] = mapped_column(String(50), nullable=False)
    anomaly_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    anomaly_threshold: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_anomalous: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    bbox: Mapped[dict[str, float] | None] = mapped_column(JSONB, nullable=True)
    affected_area_px: Mapped[float | None] = mapped_column(Float, nullable=True)
    heatmap_storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column("metadata", JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    inspection: Mapped[Inspection] = relationship(back_populates="anomaly_results")
    defect: Mapped[Defect | None] = relationship()
