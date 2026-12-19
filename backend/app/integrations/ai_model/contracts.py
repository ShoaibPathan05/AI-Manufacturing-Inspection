"""Explicit integration contracts between backend services and AI/ML model pipelines."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

from pydantic import BaseModel, Field, model_validator

from app.models.enums import ReferenceProfileStatus, Severity

SingleModelStatus = Literal["success", "unavailable", "failed"]
OverallInferenceStatus = Literal["success", "partial", "unavailable", "failed"]


class NormalizedBBox(BaseModel):
    """Bounding box normalized to 0.0-1.0 relative to original image dimensions."""

    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    width: float = Field(gt=0.0, le=1.0)
    height: float = Field(gt=0.0, le=1.0)

    @model_validator(mode="after")
    def validate_within_unit_bounds(self) -> NormalizedBBox:
        # Allow tiny floating-point rounding epsilon before clamping inside bounds.
        if self.x + self.width > 1.0001 or self.y + self.height > 1.0001:
            raise ValueError("Normalized bounding box extends outside [0.0, 1.0] image bounds.")
        self.width = min(self.width, 1.0 - self.x)
        self.height = min(self.height, 1.0 - self.y)
        return self


@dataclass(frozen=True, slots=True)
class ProductInferenceContext:
    """Normalized multi-product profile & camera context resolved for inference selection."""

    product_id: uuid.UUID
    product_code: str | None = None
    category: str | None = None
    inspection_criteria: dict[str, Any] = field(default_factory=dict)
    camera_id: uuid.UUID | None = None


@dataclass(frozen=True, slots=True)
class PreprocessedImage:
    """Decoded, EXIF-corrected RGB representation alongside preserved original dimensions."""

    original_bytes: bytes
    rgb_array: Any
    width: int
    height: int
    image_format: str

    @property
    def total_pixels(self) -> int:
        return self.width * self.height


@dataclass(frozen=True, slots=True)
class KnownDefectCandidate:
    """Single detection produced by the known-defect (YOLO) pipeline."""

    defect_type: str
    confidence: float
    bbox: NormalizedBBox
    mask_pixel_count: int | None = None
    severity_hint: Severity | None = None
    evidence_image_bytes: bytes | None = None
    evidence_content_type: str = "image/png"


@dataclass(frozen=True, slots=True)
class UnknownAnomalyCandidate:
    """Single anomaly finding produced by PatchCore / Anomalib."""

    anomaly_score: float
    bbox: NormalizedBBox | None = None
    mask_pixel_count: int | None = None
    heatmap_bytes: bytes | None = None
    heatmap_content_type: str = "image/png"
    defect_type: str = "Unknown anomaly"


@dataclass(frozen=True, slots=True)
class KnownDefectRunResult:
    """Execution result for the known-defect detector."""

    model_name: str
    model_version: str
    inference_status: SingleModelStatus
    detections: list[KnownDefectCandidate] = field(default_factory=list)
    duration_ms: float | None = None
    parameters: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    annotated_evidence_bytes: bytes | None = None


@dataclass(frozen=True, slots=True)
class UnknownAnomalyRunResult:
    """Execution result for the unknown-anomaly detector."""

    model_name: str
    model_version: str
    inference_status: SingleModelStatus
    anomalies: list[UnknownAnomalyCandidate] = field(default_factory=list)
    duration_ms: float | None = None
    parameters: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    evidence_heatmap_bytes: bytes | None = None


@dataclass(frozen=True, slots=True)
class CombinedInferenceResult:
    """Unified output emitted by InferenceOrchestrator without merging metric types."""

    known_result: KnownDefectRunResult
    anomaly_result: UnknownAnomalyRunResult
    overall_status: OverallInferenceStatus
    combined_warnings: list[str]
    model_summary: dict[str, Any]


class KnownDefectDetector(Protocol):
    """Protocol implemented by YOLO detector adapters and test doubles."""

    def predict(
        self,
        image: PreprocessedImage,
        *,
        product_id: uuid.UUID,
        confidence_threshold: float,
    ) -> KnownDefectRunResult: ...


class AnomalyDetector(Protocol):
    """Protocol implemented by PatchCore anomaly adapters and test doubles."""

    def predict(
        self,
        image: PreprocessedImage,
        *,
        product_id: uuid.UUID,
        reference_profile_status: ReferenceProfileStatus,
        anomaly_threshold: float,
    ) -> UnknownAnomalyRunResult: ...
