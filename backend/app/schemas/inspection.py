"""Pydantic v2 schemas for Inspections, Defects, and Dual-Model Summaries (OQ-08)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from app.models.enums import (
    Decision,
    DefectSource,
    InspectionSource,
    InspectionStatus,
    ReviewState,
    Severity,
)


class DefectOut(BaseModel):
    """Contract-aligned Defect record returned in inspection details."""

    defect_id: uuid.UUID
    defect_type: str
    source: DefectSource
    severity: Severity
    confidence: float | None = None
    anomaly_score: float | None = None
    bbox: dict[str, float] | None = None
    affected_area_px: float | None = None
    affected_area_ratio: float | None = None
    affected_area_mm2: float | None = None
    evidence_image_url: str | None = None
    heatmap_url: str | None = None


class SingleModelSummaryOut(BaseModel):
    """Per-model execution metadata inside model_summary.models."""

    model_name: str
    model_version: str | None = None
    inference_status: str
    duration_ms: float | None = None
    warnings: list[str] = Field(default_factory=list)


class ModelSummaryModelsOut(BaseModel):
    """Nested dual-model traceability mapping keeping known vs anomaly outputs separate."""

    known_defect: SingleModelSummaryOut
    unknown_anomaly: SingleModelSummaryOut


class ModelSummaryOut(BaseModel):
    """Combined model_summary payload matching API_CONTRACT.md §5.2 & §5.12."""

    model_name: str
    model_version: str
    inference_status: str
    warnings: list[str] = Field(default_factory=list)
    models: ModelSummaryModelsOut


class InspectionAcceptedData(BaseModel):
    """HTTP 202 Accepted response for POST /api/v1/inspections."""

    inspection_id: uuid.UUID
    status: InspectionStatus
    status_url: str


class InspectionListItemOut(BaseModel):
    """Summary inspection item returned in paginated history list."""

    inspection_id: uuid.UUID
    product_id: uuid.UUID
    product_code: str | None = None
    product_name: str | None = None
    batch_id: uuid.UUID | None = None
    serial_number: str | None = None
    barcode_value: str | None = None
    production_line_id: uuid.UUID | None = None
    camera_id: uuid.UUID | None = None
    source: InspectionSource
    status: InspectionStatus
    decision: Decision | None = None
    quality_score: float | None = None
    quality_rule_version: str | None = None
    review_state: ReviewState
    defect_count: int
    image_url: str
    created_at: datetime
    completed_at: datetime | None = None


class InspectionDetailOut(BaseModel):
    """Complete inspection result payload matching API_CONTRACT.md §5.2 & OQ-08."""

    inspection_id: uuid.UUID
    factory_id: uuid.UUID | None = None
    product_id: uuid.UUID
    product_code: str | None = None
    product_name: str | None = None
    batch_id: uuid.UUID | None = None
    serial_number: str | None = None
    barcode_value: str | None = None
    production_line_id: uuid.UUID | None = None
    camera_id: uuid.UUID | None = None
    source: InspectionSource
    status: InspectionStatus
    decision: Decision | None = None
    quality_score: float | None = None
    quality_rule_version: str | None = None
    score_breakdown: dict[str, Any] | None = None
    defects: list[DefectOut] = Field(default_factory=list)
    model_summary: ModelSummaryOut
    image_url: str
    operator_note: str | None = None
    error_message: str | None = None
    created_at: datetime
    completed_at: datetime | None = None
    review_state: ReviewState
