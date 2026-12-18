"""Pydantic schemas for model health, version registry, profile readiness, and admin governance."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class AuditLogOut(BaseModel):
    """Immutable audit trail entry."""

    id: uuid.UUID
    factory_id: uuid.UUID | None = None
    actor_user_id: uuid.UUID | None = None
    action: str
    resource_type: str
    resource_id: str | None = None
    request_id: str | None = None
    outcome: str
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class ConfigOverrideOut(BaseModel):
    """Stored non-secret system configuration override row."""

    config_key: str
    value: dict[str, Any] = Field(default_factory=dict)
    description: str | None = None
    updated_by: str | None = None
    updated_at: str


class AdminConfigOut(BaseModel):
    """Non-secret effective settings and stored override rows."""

    effective: dict[str, Any] = Field(default_factory=dict)
    overrides: list[ConfigOverrideOut] = Field(default_factory=list)
    secrets_exposed: bool = False


class ModelArtifactHealthOut(BaseModel):
    """Health and verification state for a local model artifact or memory-bank set."""

    model_name: str
    capability: str
    artifact_role: str
    status: str
    ready_for_defect_inspection: bool
    runtime_available: bool
    runtime_name: str | None = None
    notes: str
    artifact_file: str | None = None
    artifact_exists: bool
    artifact_size_bytes: int | None = None
    artifact_sha256: str | None = None
    companion_files: list[dict[str, Any]] = Field(default_factory=list)


class ModelHealthOut(BaseModel):
    """Honest overall model health based on approved, checksum-verified manifests."""

    overall_status: str
    device: str
    onnxruntime_installed: bool
    yolo_defect_ready: bool
    patchcore_ready: bool
    approved_yolo_models: list[str] = Field(default_factory=list)
    approved_patchcore_models: list[str] = Field(default_factory=list)
    registry_error: str | None = None
    artifacts: list[ModelArtifactHealthOut] = Field(default_factory=list)


class ModelVersionOut(BaseModel):
    """Registered manifest version with live artifact and checksum verification."""

    model_id: str
    model_version: str
    model_type: str
    artifact_format: str
    status: str
    verified_status: str
    artifact_file: str | None = None
    artifact_exists: bool
    artifact_size_bytes: int | None = None
    checksum_verified: bool
    runtime_supported: bool
    runtime_note: str | None = None
    product_families: list[str] = Field(default_factory=list)
    product_profiles: list[str] = Field(default_factory=list)
    camera_views: list[str] = Field(default_factory=list)
    input_width: int
    input_height: int
    framework_version: str
    preprocessing_version: str
    defect_class_mapping: dict[str, Any] = Field(default_factory=dict)
    dataset_version: str
    training_date: str
    validation_metrics: dict[str, Any] = Field(default_factory=dict)
    calibrated_thresholds: dict[str, float] = Field(default_factory=dict)
    previous_version: str | None = None
    notes: str | None = None
    is_approved_and_verified: bool


class ModelVersionsOut(BaseModel):
    """Filtered list of model registry manifest versions."""

    model_id: str | None = None
    registry_error: str | None = None
    versions: list[ModelVersionOut] = Field(default_factory=list)


class FamilyProfileStatusOut(BaseModel):
    """Per-product-family profile and model readiness status."""

    family_id: str
    display_name: str
    readiness_status: str
    coverage_status: str
    yolo_readiness: str
    patchcore_readiness: str
    products_in_factory: int = 0
    products_reference_ready: int = 0
    reference_images_in_factory: int = 0
    approved_yolo_models: list[str] = Field(default_factory=list)
    approved_patchcore_models: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)


class ModelAvailabilityOut(BaseModel):
    """Combined health, registered version counts, and per-family readiness."""

    health: ModelHealthOut
    registered_version_count: int
    approved_verified_version_count: int
    family_readiness: list[FamilyProfileStatusOut] = Field(default_factory=list)


class RegistrySyncOut(BaseModel):
    """Counts from explicit model/dataset registry synchronization."""

    model_registry: dict[str, int]
    dataset_registry: dict[str, int]
