"""Inspection, Defect, and ModelRun ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum as SAEnum,
    Float,
    ForeignKey,
    Index,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now
from app.models.enums import (
    Decision,
    DefectSource,
    InspectionSource,
    InspectionStatus,
    ReviewState,
    Severity,
)

if TYPE_CHECKING:
    from app.models.batch import Batch
    from app.models.factory import Factory
    from app.models.line_machine import Camera, ProductionLine
    from app.models.media import AnomalyResult, InspectionImage
    from app.models.product import Product
    from app.models.review import InspectionReview


def _values(enum_cls) -> list[str]:
    return [item.value for item in enum_cls]


class Inspection(Base):
    """Single inspected physical unit or inspection event."""

    __tablename__ = "inspections"
    __table_args__ = (
        CheckConstraint(
            "quality_score IS NULL OR (quality_score >= 0.0 AND quality_score <= 100.0)",
            name="quality_score_range",
        ),
        Index("ix_inspections_factory_id", "factory_id"),
        Index("ix_inspections_product_id", "product_id"),
        Index("ix_inspections_batch_id", "batch_id"),
        Index("ix_inspections_created_at", "created_at"),
        Index("ix_inspections_decision", "decision"),
        Index("ix_inspections_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    factory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("factories.id", ondelete="SET NULL"), nullable=True
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="RESTRICT"), nullable=False
    )
    batch_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("batches.id", ondelete="SET NULL"), nullable=True
    )
    serial_number: Mapped[str | None] = mapped_column(String(150), nullable=True)
    barcode_value: Mapped[str | None] = mapped_column(String(150), nullable=True)
    production_line_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("production_lines.id", ondelete="SET NULL"), nullable=True
    )
    camera_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cameras.id", ondelete="SET NULL"), nullable=True
    )
    image_storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    storage_provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    storage_bucket: Mapped[str | None] = mapped_column(String(128), nullable=True)
    image_metadata: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    source: Mapped[InspectionSource] = mapped_column(
        SAEnum(InspectionSource, values_callable=_values, native_enum=False, length=32),
        nullable=False,
        default=InspectionSource.UPLOAD,
    )
    status: Mapped[InspectionStatus] = mapped_column(
        SAEnum(InspectionStatus, values_callable=_values, native_enum=False, length=32),
        nullable=False,
        default=InspectionStatus.QUEUED,
    )
    decision: Mapped[Decision | None] = mapped_column(
        SAEnum(Decision, values_callable=_values, native_enum=False, length=32),
        nullable=True,
    )
    quality_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    quality_rule_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    review_state: Mapped[ReviewState] = mapped_column(
        SAEnum(ReviewState, values_callable=_values, native_enum=False, length=32),
        nullable=False,
        default=ReviewState.PENDING,
    )
    score_breakdown: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    operator_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    factory: Mapped[Factory | None] = relationship(back_populates="inspections")
    product: Mapped[Product] = relationship(back_populates="inspections")
    batch: Mapped[Batch | None] = relationship(back_populates="inspections")
    production_line: Mapped[ProductionLine | None] = relationship(back_populates="inspections")
    camera: Mapped[Camera | None] = relationship(back_populates="inspections")
    defects: Mapped[list[Defect]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )
    model_runs: Mapped[list[ModelRun]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )
    reviews: Mapped[list[InspectionReview]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )
    images: Mapped[list[InspectionImage]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )
    anomaly_results: Mapped[list[AnomalyResult]] = relationship(
        back_populates="inspection", cascade="all, delete-orphan"
    )


class Defect(Base):
    """Individual known defect or unknown anomaly detected on an inspection."""

    __tablename__ = "defects"
    __table_args__ = (
        CheckConstraint(
            "confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0)",
            name="confidence_range",
        ),
        Index("ix_defects_inspection_id", "inspection_id"),
        Index("ix_defects_defect_type", "defect_type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    inspection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inspections.id", ondelete="CASCADE"), nullable=False
    )
    defect_type: Mapped[str] = mapped_column(String(128), nullable=False)
    source: Mapped[DefectSource] = mapped_column(
        SAEnum(DefectSource, values_callable=_values, native_enum=False, length=32),
        nullable=False,
    )
    severity: Mapped[Severity] = mapped_column(
        SAEnum(Severity, values_callable=_values, native_enum=False, length=32),
        nullable=False,
    )
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    anomaly_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    bbox: Mapped[dict[str, float] | None] = mapped_column(JSONB, nullable=True)
    affected_area_px: Mapped[float | None] = mapped_column(Float, nullable=True)
    affected_area_ratio: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Must remain NULL unless calibrated camera geometry/scale reference exists.
    affected_area_mm2: Mapped[float | None] = mapped_column(Float, nullable=True)
    evidence_storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    heatmap_storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    artifact_metadata: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)

    inspection: Mapped[Inspection] = relationship(back_populates="defects")


class ModelRun(Base):
    """Per-model execution audit record preserving raw model status and warnings."""

    __tablename__ = "model_runs"
    __table_args__ = (Index("ix_model_runs_inspection_id", "inspection_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    inspection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("inspections.id", ondelete="CASCADE"), nullable=False
    )
    model_name: Mapped[str] = mapped_column(String(100), nullable=False)
    model_version: Mapped[str] = mapped_column(String(100), nullable=False)
    inference_status: Mapped[str] = mapped_column(String(50), nullable=False)
    parameters: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    warnings: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    duration_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    inspection: Mapped[Inspection] = relationship(back_populates="model_runs")
