"""Pydantic v2 request and response schemas for ReportLab PDF Reports (OQ-04)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.enums import Decision


class ReportFilters(BaseModel):
    """Normalized filter object persisted in reports.filters JSONB."""

    product_id: uuid.UUID | None = None
    batch_id: uuid.UUID | None = None
    production_line_id: uuid.UUID | None = None
    decision: Decision | None = None
    date_from: datetime | None = None
    date_to: datetime | None = None


class ReportCreateRequest(BaseModel):
    """Request payload for POST /api/v1/reports."""

    report_type: Literal["inspection", "summary"]
    inspection_id: uuid.UUID | None = None
    filters: ReportFilters | None = None


class ReportAcceptedData(BaseModel):
    """HTTP 202 response returned when PDF report generation is queued."""

    report_id: uuid.UUID
    status: str
    status_url: str


class ReportOut(BaseModel):
    """Response DTO for GET /api/v1/reports/{report_id}."""

    report_id: uuid.UUID
    report_type: str
    inspection_id: uuid.UUID | None = None
    status: str
    filters: dict[str, Any] = Field(default_factory=dict)
    error_message: str | None = None
    created_at: datetime
    completed_at: datetime | None = None
    download_url: str | None = None


class ReportMetadataOut(BaseModel):
    """Report artifact metadata without exposing internal storage paths or secrets."""

    report_id: uuid.UUID
    report_type: str
    inspection_id: uuid.UUID | None = None
    status: str
    filters: dict[str, Any] = Field(default_factory=dict)
    error_message: str | None = None
    created_at: datetime
    completed_at: datetime | None = None
    download_available: bool = False
    artifact_metadata: dict[str, Any] | None = None
