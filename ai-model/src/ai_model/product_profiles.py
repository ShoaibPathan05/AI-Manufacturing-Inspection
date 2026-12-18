"""Multi-product family catalog and strict product/view profile resolution."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field

DEFAULT_FAMILIES_CONFIG = Path(__file__).resolve().parents[2] / "configs" / "product_families.yaml"

INITIAL_PRODUCT_FAMILIES: tuple[str, ...] = (
    "metal_components",
    "automotive_parts",
    "plastic_products",
    "electronic_pcbs",
    "textile_fabric",
    "bottles_packaging",
)


class ProductFamilyDefinition(BaseModel):
    """Configuration defining a manufacturing product family and valid defect classes."""

    family_id: str
    display_name: str
    category_aliases: list[str] = Field(default_factory=list)
    compatible_defect_classes: list[str] = Field(default_factory=list)
    default_critical_defect_types: list[str] = Field(default_factory=list)
    recommended_datasets: list[str] = Field(default_factory=list)
    patchcore_isolation_policy: str = "strict_per_product_and_view"


class ProductProfileContext(BaseModel):
    """Resolved product profile, family, camera view, and calibration inputs for inference."""

    product_id: str
    product_code: str | None = None
    category: str | None = None
    product_family: str | None = None
    product_profile: str | None = None
    camera_view: str | None = None
    camera_id: str | None = None
    lighting_profile: str | None = None
    calibration_mm_per_px: float | None = None
    quality_rules_override: dict[str, Any] | None = None


def load_product_families(config_path: Path | None = None) -> dict[str, ProductFamilyDefinition]:
    """Load product family registry from YAML so new families require config edits only."""
    target = config_path or DEFAULT_FAMILIES_CONFIG
    if not target.is_file():
        return {}
    raw = yaml.safe_load(target.read_text(encoding="utf-8")) or {}
    families_raw = raw.get("product_families", {}) or {}
    result: dict[str, ProductFamilyDefinition] = {}
    for family_id, body in families_raw.items():
        if not isinstance(body, dict):
            continue
        result[str(family_id).strip().lower()] = ProductFamilyDefinition(
            family_id=str(family_id).strip().lower(),
            display_name=str(body.get("display_name", family_id)),
            category_aliases=[str(a).strip().lower() for a in (body.get("category_aliases") or [])],
            compatible_defect_classes=[
                str(c).strip().lower() for c in (body.get("compatible_defect_classes") or [])
            ],
            default_critical_defect_types=[
                str(c).strip().lower() for c in (body.get("default_critical_defect_types") or [])
            ],
            recommended_datasets=[str(d) for d in (body.get("recommended_datasets") or [])],
            patchcore_isolation_policy=str(
                body.get("patchcore_isolation_policy", "strict_per_product_and_view")
            ),
        )
    return result


def resolve_product_family(
    *,
    category: str | None = None,
    inspection_criteria: dict[str, Any] | None = None,
    families: dict[str, ProductFamilyDefinition] | None = None,
) -> str | None:
    """Resolve canonical product_family from explicit criteria first, then category aliases."""
    criteria = inspection_criteria if isinstance(inspection_criteria, dict) else {}
    catalog = families if families is not None else load_product_families()

    explicit_family = criteria.get("product_family")
    if isinstance(explicit_family, str) and explicit_family.strip():
        norm = explicit_family.strip().lower()
        for fam_id, fam_def in catalog.items():
            if norm == fam_id or norm in fam_def.category_aliases:
                return fam_id
        # Allow future extensible product families explicitly named in product metadata.
        return norm

    if isinstance(category, str) and category.strip():
        norm_cat = category.strip().lower()
        for fam_id, fam_def in catalog.items():
            if norm_cat == fam_id or norm_cat in fam_def.category_aliases:
                return fam_id
        return norm_cat

    return None


def resolve_product_profile_context(
    *,
    product_id: str,
    product_code: str | None = None,
    category: str | None = None,
    inspection_criteria: dict[str, Any] | None = None,
    camera_id: str | None = None,
    families: dict[str, ProductFamilyDefinition] | None = None,
) -> ProductProfileContext:
    """Resolve deterministic product profile & camera view metadata without cross-product guesswork."""
    criteria = inspection_criteria if isinstance(inspection_criteria, dict) else {}
    family = resolve_product_family(
        category=category,
        inspection_criteria=criteria,
        families=families,
    )
    raw_profile = criteria.get("product_profile")
    profile = (
        raw_profile.strip().lower()
        if isinstance(raw_profile, str) and raw_profile.strip()
        else (product_code.strip().lower() if isinstance(product_code, str) and product_code.strip() else str(product_id).lower())
    )
    raw_view = criteria.get("camera_view")
    camera_view = raw_view.strip().lower() if isinstance(raw_view, str) and raw_view.strip() else None

    raw_lighting = criteria.get("lighting_profile")
    lighting = (
        raw_lighting.strip().lower()
        if isinstance(raw_lighting, str) and raw_lighting.strip()
        else None
    )

    calib = criteria.get("camera_calibration")
    mm_per_px: float | None = None
    if isinstance(calib, dict) and calib.get("calibrated") is True:
        val = calib.get("mm_per_px")
        if isinstance(val, (int, float)) and not isinstance(val, bool) and val > 0:
            mm_per_px = float(val)

    qr_override = criteria.get("quality_rules")
    quality_rules_override = qr_override if isinstance(qr_override, dict) else None

    return ProductProfileContext(
        product_id=str(product_id),
        product_code=product_code,
        category=category,
        product_family=family,
        product_profile=profile,
        camera_view=camera_view,
        camera_id=str(camera_id) if camera_id is not None else None,
        lighting_profile=lighting,
        calibration_mm_per_px=mm_per_px,
        quality_rules_override=quality_rules_override,
    )
