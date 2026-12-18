"""Pydantic v2 schemas for Root Cause Analysis, Predictive Quality, Dashboard, and Analytics."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models.enums import Decision, InspectionStatus


class ContributingFactorOut(BaseModel):
    """Ranked possible contributing factor (never claims proven causation)."""

    label: str = "possible contributing factor"
    factor_type: str
    factor_id: str | None = None
    factor_name: str
    observed_value: float | str | None = None
    baseline_value: float | str | None = None
    time_window: str
    supporting_inspection_count: int = Field(ge=0)
    data_coverage: float = Field(ge=0.0, le=1.0)
    confidence_or_strength: float = Field(ge=0.0, le=1.0)
    explanation: str
    recommended_check: str


class RootCauseOut(BaseModel):
    """Response for GET /api/v1/inspections/{inspection_id}/root-cause."""

    inspection_id: uuid.UUID
    status: Literal["available", "insufficient_data"]
    possible_contributing_factors: list[ContributingFactorOut] = Field(default_factory=list)
    missing_data: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    explanation: str


class UncertaintyIntervalOut(BaseModel):
    """Uncertainty bounds around predictive defect rate."""

    lower_bound: float = Field(ge=0.0, le=100.0)
    upper_bound: float = Field(ge=0.0, le=100.0)
    method: str


class TrainingDataRangeOut(BaseModel):
    """Historical UTC time window used to evaluate predictive quality."""

    start: datetime
    end: datetime


class PredictiveQualityOut(BaseModel):
    """Response for GET /api/v1/analytics/predictive-quality."""

    status: Literal["available", "insufficient_data"]
    forecast_window: str
    risk_level: Literal["low", "medium", "high"] | None = None
    predicted_defect_rate: float | None = None
    uncertainty: UncertaintyIntervalOut | None = None
    training_data_range: TrainingDataRangeOut | None = None
    sample_count: int = Field(ge=0)
    minimum_required_samples: int = Field(ge=1)
    model_version: str | None = None
    generated_at: datetime
    warnings: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)


class DashboardKpisOut(BaseModel):
    total_inspections: int
    pass_count: int
    fail_count: int
    manual_review_count: int
    pass_rate: float
    fail_rate: float
    defect_rate: float
    average_quality_score: float | None = None


class DashboardRecentInspectionOut(BaseModel):
    inspection_id: uuid.UUID
    product_id: uuid.UUID
    product_name: str
    batch_id: uuid.UUID | None = None
    status: InspectionStatus
    decision: Decision | None = None
    quality_score: float | None = None
    defect_count: int
    created_at: datetime


class DefectDistributionItemOut(BaseModel):
    defect_type: str
    count: int
    percentage: float


class BatchTrendItemOut(BaseModel):
    batch_id: uuid.UUID
    batch_code: str
    total_inspections: int
    pass_rate: float
    average_quality_score: float | None = None


class LineSummaryItemOut(BaseModel):
    production_line_id: uuid.UUID
    line_name: str
    active: bool
    inspection_count: int


class LineCameraSummaryOut(BaseModel):
    active_lines: int
    active_cameras: int
    lines: list[LineSummaryItemOut] = Field(default_factory=list)


class DashboardOverviewOut(BaseModel):
    """Exact OQ-05 response payload for GET /api/v1/dashboard/overview."""

    kpis: DashboardKpisOut
    recent_inspections: list[DashboardRecentInspectionOut] = Field(default_factory=list)
    defect_distribution: list[DefectDistributionItemOut] = Field(default_factory=list)
    batch_trend: list[BatchTrendItemOut] = Field(default_factory=list)
    line_camera_summary: LineCameraSummaryOut


class AnalyticsSummaryOut(BaseModel):
    total_inspections: int
    total_defects: int
    defect_rate: float


class DefectTrendPointOut(BaseModel):
    period: str
    total_inspections: int
    defect_count: int
    defect_rate: float


class PassFailTrendPointOut(BaseModel):
    period: str
    pass_count: int
    fail_count: int
    manual_review_count: int


class SeverityDistributionOut(BaseModel):
    low: int = 0
    medium: int = 0
    high: int = 0
    critical: int = 0


class BatchComparisonItemOut(BaseModel):
    batch_id: uuid.UUID
    batch_code: str
    total_inspections: int
    defect_count: int
    pass_rate: float
    average_quality_score: float | None = None


class LineComparisonItemOut(BaseModel):
    production_line_id: uuid.UUID
    line_name: str
    total_inspections: int
    defect_count: int
    pass_rate: float


class DefectAnalyticsOut(BaseModel):
    """Exact OQ-06 response payload for GET /api/v1/analytics/defects."""

    summary: AnalyticsSummaryOut
    defect_trend: list[DefectTrendPointOut] = Field(default_factory=list)
    pass_fail_trend: list[PassFailTrendPointOut] = Field(default_factory=list)
    common_categories: list[DefectDistributionItemOut] = Field(default_factory=list)
    severity_distribution: SeverityDistributionOut
    batch_comparisons: list[BatchComparisonItemOut] = Field(default_factory=list)
    line_comparisons: list[LineComparisonItemOut] = Field(default_factory=list)
