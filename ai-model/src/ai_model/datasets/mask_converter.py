"""Mask-to-bounding-box converter enforcing justification rules before YOLO26s training."""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np
from pydantic import BaseModel, Field


@dataclass(frozen=True, slots=True)
class MaskConversionPolicy:
    """Criteria governing whether a binary pixel defect mask justifies a YOLO bounding box."""

    min_component_area_px: int = 16
    min_box_side_px: int = 4
    max_components_per_image: int = 32
    min_fill_ratio: float = 0.08  # reject ultra-sparse noise boxes spanning whole image
    is_weak_elliptical_mask: bool = False  # True for DAGM synthetic weak ellipses -> disallow YOLO box!


class DerivedYoloBox(BaseModel):
    """Single justified YOLO bounding box derived from a verified pixel defect mask."""

    class_id: int
    defect_type: str
    x_center: float = Field(ge=0.0, le=1.0)
    y_center: float = Field(ge=0.0, le=1.0)
    width: float = Field(gt=0.0, le=1.0)
    height: float = Field(gt=0.0, le=1.0)
    component_area_px: int
    fill_ratio: float
    annotation_provenance: str = "derived_from_pixel_mask"


class MaskConversionResult(BaseModel):
    """Outcome recording whether mask conversion is justified and any rejection reasons."""

    justified: bool
    boxes: list[DerivedYoloBox] = Field(default_factory=list)
    rejected_components: int = 0
    reason: str


def mask_to_yolo_bboxes(
    mask: np.ndarray,
    *,
    class_id: int,
    defect_type: str,
    policy: MaskConversionPolicy | None = None,
) -> MaskConversionResult:
    """Extract YOLO normalized [xc, yc, w, h] boxes from a binary mask only when justified.

    Weak elliptical competition masks (e.g. DAGM) or fragmented full-image speckle are rejected
    rather than teaching inaccurate loose boxes to YOLO26s.
    """
    cfg = policy or MaskConversionPolicy()
    if cfg.is_weak_elliptical_mask:
        return MaskConversionResult(
            justified=False,
            boxes=[],
            rejected_components=0,
            reason="Rejected: weak/approximate elliptical masks are not justified for tight YOLO bounding-box training.",
        )

    if mask.ndim == 3:
        gray = mask[:, :, 0]
    else:
        gray = mask
    img_h, img_w = gray.shape[:2]
    if img_h <= 0 or img_w <= 0:
        return MaskConversionResult(justified=False, reason="Empty mask array.")

    binary = (gray > 0).astype(np.uint8)
    num_labels, _, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    if num_labels <= 1:
        return MaskConversionResult(
            justified=True,
            boxes=[],
            rejected_components=0,
            reason="Clean defect-free mask (0 connected components).",
        )

    if (num_labels - 1) > cfg.max_components_per_image:
        return MaskConversionResult(
            justified=False,
            boxes=[],
            rejected_components=num_labels - 1,
            reason=(
                f"Rejected: mask fragmented into {num_labels - 1} components "
                f"(exceeds max_components_per_image={cfg.max_components_per_image}); use segmentation/anomaly model."
            ),
        )

    boxes: list[DerivedYoloBox] = []
    rejected = 0
    for comp_idx in range(1, num_labels):
        x, y, bw, bh, area = [int(v) for v in stats[comp_idx]]
        if area < cfg.min_component_area_px or bw < cfg.min_box_side_px or bh < cfg.min_box_side_px:
            rejected += 1
            continue
        box_area = bw * bh
        fill = area / float(box_area) if box_area > 0 else 0.0
        if fill < cfg.min_fill_ratio:
            rejected += 1
            continue

        xc = max(0.0, min(1.0, (x + bw / 2.0) / float(img_w)))
        yc = max(0.0, min(1.0, (y + bh / 2.0) / float(img_h)))
        nw = max(1e-6, min(1.0, bw / float(img_w)))
        nh = max(1e-6, min(1.0, bh / float(img_h)))
        boxes.append(
            DerivedYoloBox(
                class_id=class_id,
                defect_type=defect_type,
                x_center=round(xc, 6),
                y_center=round(yc, 6),
                width=round(nw, 6),
                height=round(nh, 6),
                component_area_px=area,
                fill_ratio=round(fill, 4),
            )
        )

    if not boxes and rejected > 0:
        return MaskConversionResult(
            justified=False,
            boxes=[],
            rejected_components=rejected,
            reason="Rejected: all mask components failed minimum area/fill-ratio justification checks.",
        )

    return MaskConversionResult(
        justified=True,
        boxes=boxes,
        rejected_components=rejected,
        reason="Mask components satisfy tight bounding-box conversion rules.",
    )
