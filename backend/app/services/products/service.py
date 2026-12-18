"""Business logic for Product profiles and atomic Reference Image uploads."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from fastapi import UploadFile
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import CurrentContext, ensure_demo_scope_rows
from app.models.enums import ReferenceProfileStatus
from app.models.product import Product, ProductReferenceImage
from app.repositories import product_repo
from app.schemas.common import PaginationMeta
from app.schemas.product import (
    ProductCreate,
    ProductDeleteData,
    ProductDetailOut,
    ProductOut,
    ProductUpdate,
    ReferenceImageOut,
    ReferenceImageUploadData,
)
from app.services.inspections.upload_validator import (
    ValidatedImageUpload,
    read_and_validate_upload_file,
)
from app.services.storage import StorageBackend, build_scoped_object_key

logger = logging.getLogger(__name__)
ALLOWED_REFERENCE_IMAGE_TYPES = frozenset({"normal", "reference"})


def _to_product_out(product: Product, ref_count: int | None = None) -> ProductOut:
    count = ref_count if ref_count is not None else len(product.reference_images)
    return ProductOut(
        product_id=product.id,
        factory_id=product.factory_id,
        product_code=product.product_code,
        name=product.name,
        category=product.category,
        description=product.description,
        inspection_criteria=dict(product.inspection_criteria or {}),
        reference_profile_status=product.reference_profile_status,
        reference_image_count=count,
        active=product.active,
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


async def _to_reference_image_out(
    row: ProductReferenceImage,
    storage: StorageBackend,
) -> ReferenceImageOut:
    meta = dict(row.image_metadata or {})
    signed_url = await run_in_threadpool(storage.get_signed_url, row.storage_key)
    return ReferenceImageOut(
        reference_image_id=row.id,
        storage_key=row.storage_key,
        image_type=row.image_type,
        content_type=meta.get("content_type"),
        size_bytes=meta.get("size_bytes"),
        width=meta.get("width"),
        height=meta.get("height"),
        sha256=meta.get("sha256"),
        image_url=signed_url,
        created_at=row.created_at,
    )


def list_products(
    db: Session,
    *,
    ctx: CurrentContext,
    page: int,
    page_size: int,
    search: str | None = None,
    category: str | None = None,
    active: bool | None = None,
    reference_profile_status: ReferenceProfileStatus | None = None,
) -> tuple[list[ProductOut], PaginationMeta]:
    """Return paginated factory-scoped product profiles."""
    rows, meta = product_repo.list_products(
        db,
        factory_id=ctx.factory_id,
        page=page,
        page_size=page_size,
        search=search,
        category=category,
        active=active,
        reference_profile_status=reference_profile_status,
    )
    return [_to_product_out(row) for row in rows], meta


def create_product(
    db: Session,
    *,
    ctx: CurrentContext,
    payload: ProductCreate,
) -> ProductOut:
    """Create a product profile enforcing unique (factory_id, product_code)."""
    ensure_demo_scope_rows(db, ctx)
    existing = product_repo.get_product_by_code(
        db, factory_id=ctx.factory_id, product_code=payload.product_code
    )
    if existing is not None:
        raise AppError(
            status_code=409,
            code="CONFLICT",
            message=f"Product code '{payload.product_code}' already exists in this factory.",
        )

    try:
        product = product_repo.create_product(
            db,
            factory_id=ctx.factory_id,
            product_code=payload.product_code,
            name=payload.name,
            category=payload.category,
            description=payload.description,
            inspection_criteria=payload.inspection_criteria,
            active=payload.active,
        )
        db.commit()
        db.refresh(product)
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            status_code=409,
            code="CONFLICT",
            message=f"Product code '{payload.product_code}' conflicts with an existing product.",
        ) from exc

    return _to_product_out(product, ref_count=0)


async def get_product_detail(
    db: Session,
    *,
    ctx: CurrentContext,
    product_id: uuid.UUID,
    storage: StorageBackend,
) -> ProductDetailOut:
    """Fetch product profile details with signed reference-image URLs."""
    product = product_repo.get_product(
        db, factory_id=ctx.factory_id, product_id=product_id, with_reference_images=True
    )
    if product is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Product profile not found.",
        )

    ordered_refs = sorted(product.reference_images, key=lambda r: r.created_at)
    ref_items = [await _to_reference_image_out(item, storage) for item in ordered_refs]
    base = _to_product_out(product, ref_count=len(ref_items))
    return ProductDetailOut(**base.model_dump(), reference_images=ref_items)


def update_product(
    db: Session,
    *,
    ctx: CurrentContext,
    product_id: uuid.UUID,
    payload: ProductUpdate,
) -> ProductOut:
    """Update product fields safely within factory scope."""
    product = product_repo.get_product(
        db, factory_id=ctx.factory_id, product_id=product_id, with_reference_images=True
    )
    if product is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Product profile not found.",
        )

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise AppError(
            status_code=400,
            code="VALIDATION_ERROR",
            message="No fields were provided to update.",
        )

    if "product_code" in updates and updates["product_code"] is not None:
        conflict = product_repo.get_product_by_code(
            db,
            factory_id=ctx.factory_id,
            product_code=updates["product_code"],
            exclude_product_id=product.id,
        )
        if conflict is not None:
            raise AppError(
                status_code=409,
                code="CONFLICT",
                message=f"Product code '{updates['product_code']}' already exists in this factory.",
            )

    for key, value in updates.items():
        setattr(product, key, value)

    try:
        db.commit()
        db.refresh(product)
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            status_code=409,
            code="CONFLICT",
            message="Product update conflicts with an existing product code.",
        ) from exc

    return _to_product_out(product)


async def delete_product(
    db: Session,
    *,
    ctx: CurrentContext,
    product_id: uuid.UUID,
    storage: StorageBackend,
) -> ProductDeleteData:
    """Delete a product profile only when no batches or inspections reference it."""
    product = product_repo.get_product(
        db, factory_id=ctx.factory_id, product_id=product_id, with_reference_images=True
    )
    if product is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Product profile not found.",
        )

    batch_count, inspection_count = product_repo.count_product_dependencies(
        db, product_id=product.id
    )
    if batch_count > 0 or inspection_count > 0:
        raise AppError(
            status_code=409,
            code="CONFLICT",
            message=(
                "Cannot delete product profile while linked batches or inspections exist; "
                "set active=false instead."
            ),
            details={"batches": batch_count, "inspections": inspection_count},
        )

    ref_keys = [item.storage_key for item in product.reference_images]
    db.delete(product)
    db.commit()

    # Best-effort cleanup of orphaned reference images after DB commit succeeds.
    for key in ref_keys:
        try:
            await run_in_threadpool(storage.delete, key)
        except Exception as exc:  # pragma: no cover - defensive logging only
            logger.warning("Failed to delete reference image object '%s': %s", key, exc.__class__.__name__)

    return ProductDeleteData(deleted=True, product_id=product_id)


async def upload_reference_images(
    db: Session,
    *,
    ctx: CurrentContext,
    product_id: uuid.UUID,
    files: list[UploadFile],
    image_type: str,
    storage: StorageBackend,
) -> ReferenceImageUploadData:
    """Atomically validate, store, and register normal/reference images for a product (REF-01).

    Do not mark reference_profile_status='ready' here; a PatchCore memory bank must be built
    and verified separately before reference anomaly inference is considered ready.
    """
    normalized_type = image_type.strip().lower()
    if normalized_type not in ALLOWED_REFERENCE_IMAGE_TYPES:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="image_type must be 'normal' or 'reference'.",
        )

    if not files:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="At least one file must be provided in multipart field 'images'.",
        )

    product = product_repo.get_product(db, factory_id=ctx.factory_id, product_id=product_id)
    if product is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Product profile not found.",
        )

    settings = get_settings()
    validated_files: list[ValidatedImageUpload] = []
    for upload in files:
        validated = await read_and_validate_upload_file(
            upload,
            max_size_bytes=settings.max_upload_size_bytes,
            allowed_mime_types=settings.allowed_image_mime_types_list,
        )
        validated_files.append(validated)

    ensure_demo_scope_rows(db, ctx, settings=settings)

    written_keys: list[str] = []
    pending_rows: list[dict[str, Any]] = []
    try:
        for item in validated_files:
            ref_id = uuid.uuid4()
            bucket_name = settings.SUPABASE_BUCKET_REFERENCE_IMAGES
            object_key = f"{ctx.factory_id}/{product.id}/{ref_id}/image{item.extension}"
            storage_key = build_scoped_object_key(bucket_name, object_key)
            stored = await run_in_threadpool(
                storage.put_bytes,
                storage_key,
                item.content,
                item.content_type,
            )
            written_keys.append(stored.storage_key)
            pending_rows.append(
                {
                    "id": ref_id,
                    "storage_key": stored.storage_key,
                    "storage_provider": stored.provider,
                    "storage_bucket": stored.bucket,
                    "image_type": normalized_type,
                    "metadata": {
                        "provider": stored.provider,
                        "bucket": stored.bucket,
                        "object_key": stored.object_key,
                        "file_type": "reference_image",
                        "content_type": stored.content_type,
                        "size_bytes": stored.size_bytes,
                        "width": item.width,
                        "height": item.height,
                        "sha256": stored.sha256,
                        "product_id": str(product.id),
                        "original_filename": item.sanitized_filename,
                    },
                }
            )

        created_rows = product_repo.add_reference_images(
            db,
            product_id=product.id,
            uploaded_by=ctx.user_id,
            records=pending_rows,
        )
        db.commit()
    except Exception:
        db.rollback()
        for key in written_keys:
            try:
                await run_in_threadpool(storage.delete, key)
            except Exception as cleanup_exc:
                logger.warning(
                    "Orphan storage cleanup failed for '%s': %s",
                    key,
                    cleanup_exc.__class__.__name__,
                )
        raise

    out_items = [await _to_reference_image_out(row, storage) for row in created_rows]
    return ReferenceImageUploadData(
        product_id=product.id,
        uploaded_count=len(out_items),
        reference_profile_status=product.reference_profile_status,
        images=out_items,
    )
