"""Product profile and reference-image REST endpoints (BE-08 & REF-01)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, File, Form, Query, UploadFile, status

from app.api.deps import (
    CurrentContextDep,
    DBSession,
    PaginationDep,
    RequestIdDep,
    StorageDep,
    SupervisorContextDep,
)
from app.models.enums import ReferenceProfileStatus
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.schemas.product import (
    ProductCreate,
    ProductDeleteData,
    ProductDetailOut,
    ProductOut,
    ProductUpdate,
    ReferenceImageUploadData,
)
from app.services.products import service as product_service

router = APIRouter(prefix="/products", tags=["Products"])


@router.get(
    "",
    response_model=ApiEnvelope[list[ProductOut]],
    summary="List paginated product profiles",
)
def list_products(
    db: DBSession,
    ctx: CurrentContextDep,
    pagination: PaginationDep,
    request_id: RequestIdDep,
    search: Annotated[str | None, Query(max_length=120)] = None,
    category: Annotated[str | None, Query(max_length=100)] = None,
    active: Annotated[bool | None, Query()] = None,
    reference_profile_status: Annotated[ReferenceProfileStatus | None, Query()] = None,
) -> ApiEnvelope[list[ProductOut]]:
    items, page_meta = product_service.list_products(
        db,
        ctx=ctx,
        page=pagination.page,
        page_size=pagination.page_size,
        search=search,
        category=category,
        active=active,
        reference_profile_status=reference_profile_status,
    )
    return ApiEnvelope(
        data=items,
        meta=ResponseMeta(request_id=request_id, pagination=page_meta),
    )


@router.post(
    "",
    response_model=ApiEnvelope[ProductOut],
    status_code=status.HTTP_201_CREATED,
    summary="Create a new product inspection profile",
)
def create_product(
    payload: ProductCreate,
    db: DBSession,
    request_id: RequestIdDep,
    ctx: SupervisorContextDep,
) -> ApiEnvelope[ProductOut]:
    created = product_service.create_product(db, ctx=ctx, payload=payload)
    return ApiEnvelope(data=created, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/{product_id}",
    response_model=ApiEnvelope[ProductDetailOut],
    summary="Get product profile detail and reference images",
)
async def get_product(
    product_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[ProductDetailOut]:
    detail = await product_service.get_product_detail(
        db, ctx=ctx, product_id=product_id, storage=storage
    )
    return ApiEnvelope(data=detail, meta=ResponseMeta(request_id=request_id))


@router.patch(
    "/{product_id}",
    response_model=ApiEnvelope[ProductOut],
    summary="Update a product inspection profile",
)
def update_product(
    product_id: uuid.UUID,
    payload: ProductUpdate,
    db: DBSession,
    request_id: RequestIdDep,
    ctx: SupervisorContextDep,
) -> ApiEnvelope[ProductOut]:
    updated = product_service.update_product(
        db, ctx=ctx, product_id=product_id, payload=payload
    )
    return ApiEnvelope(data=updated, meta=ResponseMeta(request_id=request_id))


@router.delete(
    "/{product_id}",
    response_model=ApiEnvelope[ProductDeleteData],
    summary="Delete an unused product profile",
)
async def delete_product(
    product_id: uuid.UUID,
    db: DBSession,
    storage: StorageDep,
    request_id: RequestIdDep,
    ctx: SupervisorContextDep,
) -> ApiEnvelope[ProductDeleteData]:
    result = await product_service.delete_product(
        db, ctx=ctx, product_id=product_id, storage=storage
    )
    return ApiEnvelope(data=result, meta=ResponseMeta(request_id=request_id))


@router.post(
    "/{product_id}/reference-images",
    response_model=ApiEnvelope[ReferenceImageUploadData],
    status_code=status.HTTP_201_CREATED,
    summary="Upload normal/reference images for PatchCore baseline (REF-01)",
)
async def upload_reference_images(
    product_id: uuid.UUID,
    images: Annotated[list[UploadFile], File(description="One or more reference image files")],
    db: DBSession,
    ctx: CurrentContextDep,
    storage: StorageDep,
    request_id: RequestIdDep,
    image_type: Annotated[str, Form()] = "normal",
) -> ApiEnvelope[ReferenceImageUploadData]:
    result = await product_service.upload_reference_images(
        db,
        ctx=ctx,
        product_id=product_id,
        files=images,
        image_type=image_type,
        storage=storage,
    )
    return ApiEnvelope(data=result, meta=ResponseMeta(request_id=request_id))
