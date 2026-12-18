"""Public dataset coverage and hackathon demonstration endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query, Response
from starlette.concurrency import run_in_threadpool

from app.api.deps import CurrentContextDep, DBSession, RequestIdDep
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.schemas.demo import (
    DemoSamplesCatalogOut,
    ProductFamiliesListOut,
    ProductFamilyCoverageOut,
)
from app.schemas.governance import FamilyProfileStatusOut
from app.services import demo_catalog, governance

router = APIRouter(tags=["Public Datasets & Demo"])


@router.get(
    "/product-families",
    response_model=ApiEnvelope[ProductFamiliesListOut],
    summary="List all 6 supported product families and honest public dataset coverage status",
)
def list_product_families(
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[ProductFamiliesListOut]:
    _ = ctx
    payload = demo_catalog.list_product_family_coverages(get_settings())
    return ApiEnvelope(data=payload, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/product-families/{family_id}",
    response_model=ApiEnvelope[ProductFamilyCoverageOut],
    summary="Retrieve details and model readiness for a single product family",
)
def get_product_family(
    family_id: str,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[ProductFamilyCoverageOut]:
    _ = ctx
    payload = demo_catalog.list_product_family_coverages(get_settings())
    target = next((f for f in payload.families if f.family_id == family_id.strip().lower()), None)
    if target is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message=f"Product family '{family_id}' was not found.",
        )
    return ApiEnvelope(data=target, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/product-families/{family_id}/readiness",
    response_model=ApiEnvelope[FamilyProfileStatusOut],
    summary="Retrieve product-family profile and model readiness status",
)
def get_product_family_readiness(
    family_id: str,
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[FamilyProfileStatusOut]:
    profiles = governance.inspect_model_profiles(
        db, get_settings(), factory_id=ctx.factory_id
    )
    target = next(
        (p for p in profiles if p["family_id"] == family_id.strip().lower()),
        None,
    )
    if target is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message=f"Product family '{family_id}' was not found.",
        )
    return ApiEnvelope(
        data=FamilyProfileStatusOut(**target),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/demo/samples",
    response_model=ApiEnvelope[DemoSamplesCatalogOut],
    summary="List downloadable public dataset samples or clearly labeled synthetic demo fixtures",
)
def list_demo_samples(
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
    product_family: Annotated[
        str | None,
        Query(max_length=64, description="Optional product_family filter"),
    ] = None,
) -> ApiEnvelope[DemoSamplesCatalogOut]:
    _ = ctx
    payload = demo_catalog.list_demo_samples(
        get_settings(), product_family=product_family
    )
    return ApiEnvelope(data=payload, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/demo/samples/{sample_id}/image",
    summary="Fetch sample bytes for a dataset-backed or synthetic demonstration image",
    responses={
        200: {"description": "Sample PNG/JPEG image bytes"},
        404: {"description": "Unknown demo sample ID"},
    },
)
async def download_demo_sample_image(
    sample_id: str,
    ctx: CurrentContextDep,
) -> Response:
    _ = ctx
    raw_bytes, media_type, filename = await run_in_threadpool(
        demo_catalog.get_demo_sample_image,
        get_settings(),
        sample_id,
    )
    return Response(
        content=raw_bytes,
        media_type=media_type,
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
