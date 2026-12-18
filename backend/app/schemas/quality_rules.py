"""Pydantic v2 schemas for configurable Quality Rules (OQ-07)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator, model_validator


class SeverityPenaltiesConfig(BaseModel):
    """Penalty weights per defect severity tier."""

    low: float = Field(default=5.0, ge=0.0, le=100.0)
    medium: float = Field(default=15.0, ge=0.0, le=100.0)
    high: float = Field(default=30.0, ge=0.0, le=100.0)
    critical: float = Field(default=100.0, ge=0.0, le=100.0)


class QualityRulesConfig(BaseModel):
    """Versioned QualityRuleVersion.rules JSONB schema matching API_CONTRACT.md §5.10."""

    pass_min_score: float = Field(default=90.0, ge=0.0, le=100.0)
    manual_review_min_score: float = Field(default=70.0, ge=0.0, le=100.0)
    severity_penalties: SeverityPenaltiesConfig = Field(default_factory=SeverityPenaltiesConfig)
    per_defect_max_penalty: float = Field(default=40.0, ge=0.0, le=100.0)
    max_total_penalty_per_type: float = Field(default=60.0, ge=0.0, le=100.0)
    deduplication_iou_threshold: float = Field(default=0.5, ge=0.0, le=1.0)
    critical_defect_types: list[str] = Field(default_factory=lambda: ["crack", "hole"])
    fail_on_critical_defect: bool = True
    manual_review_on_unknown_anomaly: bool = True
    manual_review_min_confidence: float = Field(default=0.5, ge=0.0, le=1.0)
    is_demo_default: bool = True
    note: str | None = None

    @field_validator("critical_defect_types")
    @classmethod
    def normalize_critical_types(cls, values: list[str]) -> list[str]:
        normalized: list[str] = []
        for raw in values:
            item = raw.strip().lower()
            if item and item not in normalized:
                normalized.append(item)
        return normalized

    @model_validator(mode="after")
    def validate_threshold_band(self) -> QualityRulesConfig:
        if self.manual_review_min_score >= self.pass_min_score:
            raise ValueError(
                "manual_review_min_score must be strictly lower than pass_min_score."
            )
        return self


def normalize_rules_dict(raw_rules: dict[str, Any] | None) -> QualityRulesConfig:
    """Coerce stored JSONB (including minimal legacy seed rows) into full QualityRulesConfig."""
    if not raw_rules:
        return QualityRulesConfig()
    defaults = QualityRulesConfig().model_dump()
    merged = {**defaults, **raw_rules}
    if isinstance(raw_rules.get("severity_penalties"), dict):
        merged["severity_penalties"] = {
            **defaults["severity_penalties"],
            **raw_rules["severity_penalties"],
        }
    return QualityRulesConfig.model_validate(merged)


class QualityRulesOut(BaseModel):
    """Response DTO for GET / PATCH /api/v1/settings/quality-rules."""

    id: uuid.UUID | None
    version: str
    active_from: datetime
    created_by: uuid.UUID | None
    rules: QualityRulesConfig


class QualityRulesPatchRequest(BaseModel):
    """PATCH body accepting { rules: ... } with full or partial overrides."""

    rules: dict[str, Any] = Field(..., min_length=1)
