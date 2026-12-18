"""Deterministic pixel, area ratio, and calibrated physical-area measurements."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.integrations.ai_model.contracts import NormalizedBBox


@dataclass(frozen=True, slots=True)
class DefectMeasurement:
    """Computed damage areas with explicit separation between pixel and calibrated physical units."""

    affected_area_px: float | None
    affected_area_ratio: float | None
    affected_area_mm2: float | None
    area_method: str | None
    calibration_missing: bool
    warnings: list[str]


def extract_calibration_mm_per_px(product_criteria: dict[str, Any] | None) -> float | None:
    """Return verified mm_per_px scale factor only when camera calibration is explicitly present."""
    if not isinstance(product_criteria, dict):
        return None
    calibration = product_criteria.get("camera_calibration")
    if not isinstance(calibration, dict):
        return None
    if calibration.get("calibrated") is not True:
        return None
    mm_per_px = calibration.get("mm_per_px")
    if isinstance(mm_per_px, (int, float)) and not isinstance(mm_per_px, bool) and mm_per_px > 0:
        return float(mm_per_px)
    return None


def measure_defect_area(
    *,
    image_width: int,
    image_height: int,
    bbox: NormalizedBBox | None,
    mask_pixel_count: int | None = None,
    product_criteria: dict[str, Any] | None = None,
) -> DefectMeasurement:
    """Measure pixel area and ratio; strictly set affected_area_mm2=None without calibration."""
    total_pixels = image_width * image_height
    affected_area_px: float | None = None
    area_method: str | None = None

    if mask_pixel_count is not None and mask_pixel_count >= 0:
        affected_area_px = float(min(mask_pixel_count, total_pixels))
        area_method = "segmentation_mask"
    elif bbox is not None and total_pixels > 0:
        bbox_px = bbox.width * float(image_width) * bbox.height * float(image_height)
        affected_area_px = round(min(float(total_pixels), max(0.0, bbox_px)), 2)
        area_method = "bbox_upper_bound"

    affected_area_ratio: float | None = None
    if affected_area_px is not None and total_pixels > 0:
        affected_area_ratio = round(min(1.0, max(0.0, affected_area_px / float(total_pixels))), 6)

    mm_per_px = extract_calibration_mm_per_px(product_criteria)
    if mm_per_px is None:
        return DefectMeasurement(
            affected_area_px=affected_area_px,
            affected_area_ratio=affected_area_ratio,
            affected_area_mm2=None,
            area_method=area_method,
            calibration_missing=True,
            warnings=["Physical area unavailable: camera calibration missing"],
        )

    affected_mm2: float | None = None
    if affected_area_px is not None:
        affected_mm2 = round(affected_area_px * (mm_per_px**2), 4)

    return DefectMeasurement(
        affected_area_px=affected_area_px,
        affected_area_ratio=affected_area_ratio,
        affected_area_mm2=affected_mm2,
        area_method=area_method,
        calibration_missing=False,
        warnings=[],
    )
