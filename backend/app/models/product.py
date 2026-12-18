"""Product profile and ProductReferenceImage ORM models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utc_now
from app.models.enums import ReferenceProfileStatus

if TYPE_CHECKING:
    from app.models.batch import Batch
    from app.models.factory import Factory
    from app.models.inspection import Inspection


def _enum_values(enum_cls: type[ReferenceProfileStatus]) -> list[str]:
    return [item.value for item in enum_cls]


class Product(Base):
    """Product type / inspection profile (never an individual physical unit)."""

    __tablename__ = "products"
    __table_args__ = (
        UniqueConstraint("factory_id", "product_code", name="uq_products_factory_product_code"),
        Index(
            "uq_products_product_code_null_factory",
            "product_code",
            unique=True,
            postgresql_where=text("factory_id IS NULL"),
        ),
        Index("ix_products_factory_id", "factory_id"),
        Index("ix_products_product_code", "product_code"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    factory_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("factories.id", ondelete="SET NULL"), nullable=True
    )
    product_code: Mapped[str] = mapped_column(String(100), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    inspection_criteria: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    reference_profile_status: Mapped[ReferenceProfileStatus] = mapped_column(
        SAEnum(
            ReferenceProfileStatus,
            values_callable=_enum_values,
            native_enum=False,
            length=32,
        ),
        nullable=False,
        default=ReferenceProfileStatus.NOT_READY,
    )
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    factory: Mapped[Factory | None] = relationship(back_populates="products")
    reference_images: Mapped[list[ProductReferenceImage]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    batches: Mapped[list[Batch]] = relationship(back_populates="product")
    inspections: Mapped[list[Inspection]] = relationship(back_populates="product")


class ProductReferenceImage(Base):
    """Normal/reference images used to build product-specific PatchCore memory banks."""

    __tablename__ = "product_reference_images"
    __table_args__ = (Index("ix_product_reference_images_product_id", "product_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    storage_provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    storage_bucket: Mapped[str | None] = mapped_column(String(128), nullable=True)
    image_type: Mapped[str] = mapped_column(String(32), nullable=False, default="normal")
    image_metadata: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSONB, nullable=False, default=dict
    )
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    product: Mapped[Product] = relationship(back_populates="reference_images")
