"""Approved public dataset registry, license, provenance, availability, and coverage endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentContextDep, DBSession, RequestIdDep
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.integrations.ai_model.registry_bridge import ensure_ai_model_importable
from app.models.ai_registry import DatasetProvenance, DatasetRegistry
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.services import demo_catalog, governance

router = APIRouter(prefix="/datasets", tags=["Datasets"])


class DatasetRegistryItemOut(BaseModel):
    """Approved public dataset metadata, license, attribution, and local disk status."""

    dataset_key: str
    display_name: str
    original_publisher: str
    download_url: str
    image_license: str
    annotation_license: str = ""
    attribution_requirements: str
    commercial_restrictions: str = ""
    redistribution_restrictions: str = ""
    model_training_permission: str = ""
    verified_date: str = ""
    license_verified: bool = False
    commercial_use_allowed: bool
    download_approved_by_user: bool
    annotation_type: str = ""
    product_families: list[str] = Field(default_factory=list)
    reference_normal_count: int | None = None
    reference_defect_count: int | None = None
    reference_total_count: int | None = None
    subset_notes: str | None = None
    expected_sha256: str | None = None
    expected_size_bytes: int | None = None
    archive_filename: str | None = None
    local_archive_status: str
    local_archive_bytes: int | None = None
    archive_sha256: str | None = None


class DatasetProvenanceEventOut(BaseModel):
    """Stored provenance event for a dataset registry row."""

    action: str
    source_url: str | None = None
    archive_filename: str | None = None
    checksum_sha256: str | None = None
    file_size_bytes: int | None = None
    relative_path: str | None = None
    verified_at: str
    details: dict[str, Any] = Field(default_factory=dict)


class DatasetDetailOut(DatasetRegistryItemOut):
    """Dataset registry record with stored provenance events."""

    provenance_events: list[DatasetProvenanceEventOut] = Field(default_factory=list)


class DatasetCategoryCoverageItemOut(BaseModel):
    """Category coverage of approved datasets for one product family."""

    family_id: str
    display_name: str
    coverage_status: str
    local_image_count: int = 0
    local_normal_image_count: int = 0
    local_defective_image_count: int = 0
    annotation_availability: str
    yolo_readiness: str
    yolo_target_arch: str
    patchcore_readiness: str
    approved_yolo_models: list[str] = Field(default_factory=list)
    approved_patchcore_models: list[str] = Field(default_factory=list)
    limitations: str = ""
    dataset_sources: list[str] = Field(default_factory=list)


class DatasetCategoryCoverageOut(BaseModel):
    """Six-family dataset coverage summary."""

    policy: str
    yolo_target_arch: str
    families: list[DatasetCategoryCoverageItemOut] = Field(default_factory=list)


class DatasetProvenanceEntryOut(BaseModel):
    """Dataset provenance evidence summary with real local archive state."""

    dataset_key: str
    display_name: str
    image_license: str
    attribution_requirements: str
    local_evidence: dict[str, Any] = Field(default_factory=dict)
    stored_events: list[DatasetProvenanceEventOut] = Field(default_factory=list)


class DatasetProvenanceListOut(BaseModel):
    """Approved dataset provenance listing and stored event count."""

    provenance: list[DatasetProvenanceEntryOut] = Field(default_factory=list)
    stored_event_count: int = 0


def _stored_events_by_key(db: DBSession) -> dict[str, list[DatasetProvenanceEventOut]]:
    rows = db.execute(
        select(DatasetProvenance, DatasetRegistry)
        .join(DatasetRegistry, DatasetRegistry.id == DatasetProvenance.dataset_registry_id)
        .order_by(DatasetProvenance.verified_at.desc())
    ).all()
    events: dict[str, list[DatasetProvenanceEventOut]] = {}
    for provenance, registry in rows:
        events.setdefault(registry.dataset_key, []).append(
            DatasetProvenanceEventOut(
                action=provenance.action,
                source_url=provenance.source_url,
                archive_filename=provenance.archive_filename,
                checksum_sha256=provenance.checksum_sha256,
                file_size_bytes=provenance.file_size_bytes,
                relative_path=provenance.relative_path,
                verified_at=provenance.verified_at.isoformat(),
                details=dict(provenance.details or {}),
            )
        )
    return events


@router.get(
    "",
    response_model=ApiEnvelope[list[DatasetRegistryItemOut]],
    summary="List approved public datasets with verified licenses, attribution, and local availability",
)
def list_approved_datasets(
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[list[DatasetRegistryItemOut]]:
    _ = ctx
    items = governance.load_approved_datasets(get_settings())
    return ApiEnvelope(
        data=[DatasetRegistryItemOut(**item) for item in items],
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/category-coverage",
    response_model=ApiEnvelope[DatasetCategoryCoverageOut],
    summary="Retrieve approved dataset coverage and annotation readiness per product category",
)
def get_dataset_category_coverage(
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[DatasetCategoryCoverageOut]:
    _ = ctx
    payload = demo_catalog.list_product_family_coverages(get_settings())
    families = [
        DatasetCategoryCoverageItemOut(
            family_id=item.family_id,
            display_name=item.display_name,
            coverage_status=item.coverage_status,
            local_image_count=item.local_image_count,
            local_normal_image_count=item.local_normal_image_count,
            local_defective_image_count=item.local_defective_image_count,
            annotation_availability=item.annotation_availability,
            yolo_readiness=item.yolo_readiness,
            yolo_target_arch=item.yolo_target_arch,
            patchcore_readiness=item.patchcore_readiness,
            approved_yolo_models=item.approved_yolo_models,
            approved_patchcore_models=item.approved_patchcore_models,
            limitations=item.limitations,
            dataset_sources=[src.dataset_key for src in item.dataset_sources],
        )
        for item in payload.families
    ]
    return ApiEnvelope(
        data=DatasetCategoryCoverageOut(
            policy=payload.policy,
            yolo_target_arch=payload.yolo_target_arch,
            families=families,
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/provenance",
    response_model=ApiEnvelope[DatasetProvenanceListOut],
    summary="List approved dataset license provenance and local archive verification evidence",
)
def list_dataset_provenance(
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[DatasetProvenanceListOut]:
    _ = ctx
    stored = _stored_events_by_key(db)
    raw = governance.list_dataset_provenance(db, get_settings())
    entries = [
        DatasetProvenanceEntryOut(
            dataset_key=entry["dataset_key"],
            display_name=entry["display_name"],
            image_license=entry["image_license"],
            attribution_requirements=entry["attribution_requirements"],
            local_evidence=entry["local_evidence"],
            stored_events=stored.get(entry["dataset_key"], []),
        )
        for entry in raw["provenance"]
    ]
    return ApiEnvelope(
        data=DatasetProvenanceListOut(
            provenance=entries,
            stored_event_count=raw["stored_event_count"],
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/{dataset_key}",
    response_model=ApiEnvelope[DatasetDetailOut],
    summary="Retrieve approved dataset license, attribution, availability, and provenance detail",
)
def get_approved_dataset(
    dataset_key: str,
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[DatasetDetailOut]:
    _ = ctx
    item = governance.find_approved_dataset(get_settings(), dataset_key)
    if item is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Approved dataset was not found.",
        )
    events = _stored_events_by_key(db).get(item["dataset_key"], [])
    return ApiEnvelope(
        data=DatasetDetailOut(**item, provenance_events=events),
        meta=ResponseMeta(request_id=request_id),
    )
