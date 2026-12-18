"""Factory (tenant) and User ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now

if TYPE_CHECKING:
    from app.models.batch import Batch
    from app.models.inspection import Inspection
    from app.models.line_machine import ProductionLine
    from app.models.product import Product
    from app.models.quality_rule import QualityRuleVersion
    from app.models.report import Report


class Factory(Base):
    """Manufacturing plant / tenant boundary."""

    __tablename__ = "factories"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    settings: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    users: Mapped[list[User]] = relationship(back_populates="factory")
    products: Mapped[list[Product]] = relationship(back_populates="factory")
    batches: Mapped[list[Batch]] = relationship(back_populates="factory")
    production_lines: Mapped[list[ProductionLine]] = relationship(back_populates="factory")
    inspections: Mapped[list[Inspection]] = relationship(back_populates="factory")
    quality_rule_versions: Mapped[list[QualityRuleVersion]] = relationship(back_populates="factory")
    reports: Mapped[list[Report]] = relationship(back_populates="factory")


class User(Base):
    """Factory operator, inspector, supervisor, or admin user."""

    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("factory_id", "email", name="uq_users_factory_email"),
        Index("ix_users_factory_id", "factory_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    factory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("factories.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(50), nullable=False, default="operator")
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    factory: Mapped[Factory | None] = relationship(back_populates="users")
