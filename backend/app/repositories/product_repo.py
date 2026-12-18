"""Database repository for factory-scoped Product and ProductReferenceImage queries."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.batch import Batch
from app.models.enums import ReferenceProfileStatus
from app.models.inspection import Inspection
from app.models.product import Product, ProductReferenceImage
from app.repositories.common import paginate_scalars
from app.schemas.common import PaginationMeta


def list_products(
    db: Session,
    *,
    factory_id: uuid.UUID,
    page: int,
    page_size: int,
    search: str | None = None,
    category: str | None = None,
    active: bool | None = None,
    reference_profile_status: ReferenceProfileStatus | None = None,
) -> tuple[list[Product], PaginationMeta]:
    """List products within factory scope with deterministic sorting and filters."""
    stmt = (
        select(Product)
        .options(selectinload(Product.reference_images))
        .where(Product.factory_id == factory_id)
    )
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Product.product_code.ilike(pattern),
                Product.name.ilike(pattern),
                Product.category.ilike(pattern),
            )
        )
    if category:
        stmt = stmt.where(Product.category == category.strip())
    if active is not None:
        stmt = stmt.where(Product.active == active)
    if reference_profile_status is not None:
        stmt = stmt.where(Product.reference_profile_status == reference_profile_status)

    stmt = stmt.order_by(Product.created_at.desc(), Product.id.asc())
    return paginate_scalars(db, stmt, page=page, page_size=page_size)


def get_product(
    db: Session,
    *,
    factory_id: uuid.UUID,
    product_id: uuid.UUID,
    with_reference_images: bool = False,
) -> Product | None:
    """Fetch a single product inside the factory scope."""
    stmt = select(Product).where(Product.id == product_id, Product.factory_id == factory_id)
    if with_reference_images:
        stmt = stmt.options(selectinload(Product.reference_images))
    return db.scalar(stmt)


def get_product_by_code(
    db: Session,
    *,
    factory_id: uuid.UUID,
    product_code: str,
    exclude_product_id: uuid.UUID | None = None,
) -> Product | None:
    """Check whether a product_code already exists in the given factory."""
    stmt = select(Product).where(
        Product.factory_id == factory_id,
        Product.product_code == product_code,
    )
    if exclude_product_id is not None:
        stmt = stmt.where(Product.id != exclude_product_id)
    return db.scalar(stmt)


def create_product(
    db: Session,
    *,
    factory_id: uuid.UUID,
    product_code: str,
    name: str,
    category: str | None,
    description: str | None,
    inspection_criteria: dict[str, Any],
    active: bool,
) -> Product:
    """Insert a new Product row with initial not_ready reference profile status."""
    product = Product(
        factory_id=factory_id,
        product_code=product_code,
        name=name,
        category=category,
        description=description,
        inspection_criteria=inspection_criteria,
        reference_profile_status=ReferenceProfileStatus.NOT_READY,
        active=active,
    )
    db.add(product)
    db.flush()
    return product


def add_reference_images(
    db: Session,
    *,
    product_id: uuid.UUID,
    uploaded_by: uuid.UUID | None,
    records: list[dict[str, Any]],
) -> list[ProductReferenceImage]:
    """Insert ProductReferenceImage rows inside an open transaction."""
    created: list[ProductReferenceImage] = []
    for item in records:
        row = ProductReferenceImage(
            id=item.get("id", uuid.uuid4()),
            product_id=product_id,
            storage_key=item["storage_key"],
            storage_provider=item.get("storage_provider"),
            storage_bucket=item.get("storage_bucket"),
            image_type=item["image_type"],
            image_metadata=item["metadata"],
            uploaded_by=uploaded_by,
        )
        db.add(row)
        created.append(row)
    db.flush()
    return created


def count_product_dependencies(db: Session, *, product_id: uuid.UUID) -> tuple[int, int]:
    """Return (batch_count, inspection_count) referencing this product."""
    batches = int(db.scalar(select(func.count(Batch.id)).where(Batch.product_id == product_id)) or 0)
    inspections = int(
        db.scalar(select(func.count(Inspection.id)).where(Inspection.product_id == product_id)) or 0
    )
    return batches, inspections
