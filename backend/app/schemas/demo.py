"""Pydantic v2 schemas for 6-family public dataset coverage and hackathon demo sample selection."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PublicDatasetSourceOut(BaseModel):
    """Audited public dataset metadata and license verification status."""

    dataset_key: str
    display_name: str
    original_publisher: str
    download_url: str
    image_license: str
    annotation_license: str
    attribution_requirements: str
    commercial_restrictions: str
    redistribution_restrictions: str
    model_training_permission: str
    verified_date: str
    license_verified: bool
    commercial_use_allowed: bool
    download_approved_by_user: bool
    annotation_type: str
    product_families: list[str] = Field(default_factory=list)
    reference_normal_count: int | None = None
    reference_defect_count: int | None = None
    reference_total_count: int | None = None
    subset_notes: str | None = None


class ProductFamilyCoverageOut(BaseModel):
    """Configured product family paired with live disk dataset counts and training readiness."""

    family_id: str
    display_name: str
    category_aliases: list[str] = Field(default_factory=list)
    compatible_defect_classes: list[str] = Field(default_factory=list)
    default_critical_defect_types: list[str] = Field(default_factory=list)
    recommended_datasets: list[str] = Field(default_factory=list)
    patchcore_isolation_policy: str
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
    limitations: str
    dataset_sources: list[PublicDatasetSourceOut] = Field(default_factory=list)


class ProductFamiliesListOut(BaseModel):
    """Top-level payload returned by GET /api/v1/product-families."""

    policy: str
    yolo_target_arch: str
    families: list[ProductFamilyCoverageOut] = Field(default_factory=list)


class DemoSampleOut(BaseModel):
    """Selectable demo sample strictly distinguishing downloaded datasets from synthetic fixtures."""

    sample_id: str
    product_family: str
    display_label: str
    condition: Literal["normal", "defective"]
    sample_origin: Literal["public_dataset_sample", "synthetic_demo_fixture"]
    is_real_dataset: bool
    dataset_source: str | None = None
    image_license: str | None = None
    filename: str
    mime_type: str
    image_url: str
    expected_defect_hint: str | None = None


class DemoSamplesCatalogOut(BaseModel):
    """Payload returned by GET /api/v1/demo/samples."""

    policy: str
    disclaimer: str
    samples: list[DemoSampleOut] = Field(default_factory=list)
