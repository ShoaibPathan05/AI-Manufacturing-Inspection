"""ProductionLine, Machine, Camera, and SensorReading ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now

if TYPE_CHECKING:
    from app.models.batch import Batch
    from app.models.factory import Factory
    from app.models.inspection import Inspection


class ProductionLine(Base):
    """Manufacturing production line within a factory."""

    __tablename__ = "production_lines"
    __table_args__ = (
        UniqueConstraint("factory_id", "code", name="uq_production_lines_factory_code"),
        Index("ix_production_lines_factory_id", "factory_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    factory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("factories.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    code: Mapped[str] = mapped_column(String(64), nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    factory: Mapped[Factory | None] = relationship(back_populates="production_lines")
    machines: Mapped[list[Machine]] = relationship(
        back_populates="production_line", cascade="all, delete-orphan"
    )
    cameras: Mapped[list[Camera]] = relationship(
        back_populates="production_line", cascade="all, delete-orphan"
    )
    batches: Mapped[list[Batch]] = relationship(back_populates="production_line")
    inspections: Mapped[list[Inspection]] = relationship(back_populates="production_line")


class Machine(Base):
    """Industrial machine associated with a production line."""

    __tablename__ = "machines"
    __table_args__ = (Index("ix_machines_production_line_id", "production_line_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    production_line_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("production_lines.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    machine_code: Mapped[str] = mapped_column(String(64), nullable=False)
    machine_type: Mapped[str] = mapped_column(String(100), nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    production_line: Mapped[ProductionLine] = relationship(back_populates="machines")
    sensor_readings: Mapped[list[SensorReading]] = relationship(
        back_populates="machine", cascade="all, delete-orphan"
    )


class Camera(Base):
    """Inspection camera on a production line (stores secret reference only, never plaintext credentials)."""

    __tablename__ = "cameras"
    __table_args__ = (Index("ix_cameras_production_line_id", "production_line_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    production_line_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("production_lines.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    source_type: Mapped[str] = mapped_column(String(50), nullable=False)
    config_secret_ref: Mapped[str | None] = mapped_column(String(255), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    production_line: Mapped[ProductionLine] = relationship(back_populates="cameras")
    inspections: Mapped[list[Inspection]] = relationship(back_populates="camera")


class SensorReading(Base):
    """Time-series machine sensor telemetry used for root-cause and predictive analytics."""

    __tablename__ = "sensor_readings"
    __table_args__ = (
        Index("ix_sensor_readings_machine_metric_time", "machine_id", "metric_name", "recorded_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    machine_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("machines.id", ondelete="CASCADE"), nullable=False
    )
    metric_name: Mapped[str] = mapped_column(String(100), nullable=False)
    numeric_value: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(32), nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    machine: Mapped[Machine] = relationship(back_populates="sensor_readings")
