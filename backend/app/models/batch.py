"""Production Batch ORM model."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now

if TYPE_CHECKING:
    from app.models.factory import Factory
    from app.models.inspection import Inspection
    from app.models.line_machine import ProductionLine
    from app.models.product import Product


class Batch(Base):
    """Production lot linked to a Product profile."""

    __tablename__ = "batches"
    __table_args__ = (
        UniqueConstraint("factory_id", "batch_code", name="uq_batches_factory_batch_code"),
        Index(
            "uq_batches_batch_code_null_factory",
            "batch_code",
            unique=True,
            postgresql_where=text("factory_id IS NULL"),
        ),
        Index("ix_batches_factory_id", "factory_id"),
        Index("ix_batches_product_id", "product_id"),
        Index("ix_batches_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    factory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("factories.id", ondelete="SET NULL"), nullable=True
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="RESTRICT"), nullable=False
    )
    batch_code: Mapped[str] = mapped_column(String(100), nullable=False)
    production_line_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("production_lines.id", ondelete="SET NULL"), nullable=True
    )
    planned_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(50), nullable=False, default="active")
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    factory: Mapped[Factory | None] = relationship(back_populates="batches")
    product: Mapped[Product] = relationship(back_populates="batches")
    production_line: Mapped[ProductionLine | None] = relationship(back_populates="batches")
    inspections: Mapped[list[Inspection]] = relationship(back_populates="batch")
