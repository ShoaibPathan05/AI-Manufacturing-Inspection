"""Camera physical calibration utilities (required before computing mm / mm^2 dimensions)."""

from __future__ import annotations

import math
from pydantic import BaseModel, Field


class CameraCalibrationProfile(BaseModel):
    """Explicit physical geometry specification stored in Product.inspection_criteria."""

    calibrated: bool = True
    mm_per_px: float = Field(gt=0.0)
    working_distance_mm: float | None = Field(default=None, gt=0.0)
    camera_view: str = "top_down"
    calibration_method: str = "reference_target_measurement"
    calibrated_at_utc: str | None = None


def compute_mm_per_px_from_reference_span(
    *,
    pixel_span: float,
    known_physical_mm: float,
) -> float:
    """Compute verified mm_per_px ratio from a measured rigid reference span in pixels."""
    if pixel_span <= 0 or known_physical_mm <= 0:
        raise ValueError("Both pixel_span and known_physical_mm must be strictly positive.")
    return round(float(known_physical_mm) / float(pixel_span), 8)


def estimate_linear_and_area_mm(
    *,
    pixel_width: float,
    pixel_height: float,
    pixel_area: float,
    mm_per_px: float | None,
) -> dict[str, float | None]:
    """Convert pixel dimensions to physical mm / mm^2 strictly when calibration exists."""
    if mm_per_px is None or mm_per_px <= 0:
        return {"width_mm": None, "height_mm": None, "area_mm2": None}
    return {
        "width_mm": round(pixel_width * mm_per_px, 4),
        "height_mm": round(pixel_height * mm_per_px, 4),
        "area_mm2": round(pixel_area * (mm_per_px * mm_per_px), 4),
    }
