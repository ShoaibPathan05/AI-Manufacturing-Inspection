"""Service exposing verified 6-family dataset coverage & clearly labeled demo sample fixtures."""

from __future__ import annotations

import io
import json
import mimetypes
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw

from app.core.config import Settings
from app.core.exceptions import AppError
from app.integrations.ai_model.registry_bridge import ensure_ai_model_importable
from app.schemas.demo import (
    DemoSampleOut,
    DemoSamplesCatalogOut,
    ProductFamiliesListOut,
    ProductFamilyCoverageOut,
    PublicDatasetSourceOut,
)


@dataclass(frozen=True, slots=True)
class _SyntheticSpec:
    sample_id: str
    product_family: str
    display_label: str
    condition: str  # "normal" | "defective"
    expected_defect_hint: str | None
    base_rgb: tuple[int, int, int]
    accent_rgb: tuple[int, int, int]


_SYNTHETIC_FIXTURES: tuple[_SyntheticSpec, ...] = (
    _SyntheticSpec(
        sample_id="synth-metal_components-normal",
        product_family="metal_components",
        display_label="Metal Sheet — Normal Surface Fixture",
        condition="normal",
        expected_defect_hint=None,
        base_rgb=(172, 178, 186),
        accent_rgb=(140, 148, 156),
    ),
    _SyntheticSpec(
        sample_id="synth-metal_components-defective",
        product_family="metal_components",
        display_label="Metal Sheet — Surface Scratch Fixture",
        condition="defective",
        expected_defect_hint="scratch",
        base_rgb=(172, 178, 186),
        accent_rgb=(140, 148, 156),
    ),
    _SyntheticSpec(
        sample_id="synth-automotive_parts-normal",
        product_family="automotive_parts",
        display_label="Automotive Casting — Normal Fixture",
        condition="normal",
        expected_defect_hint=None,
        base_rgb=(110, 116, 122),
        accent_rgb=(85, 92, 98),
    ),
    _SyntheticSpec(
        sample_id="synth-automotive_parts-defective",
        product_family="automotive_parts",
        display_label="Automotive Casting — Structural Crack Fixture",
        condition="defective",
        expected_defect_hint="crack",
        base_rgb=(110, 116, 122),
        accent_rgb=(85, 92, 98),
    ),
    _SyntheticSpec(
        sample_id="synth-plastic_products-normal",
        product_family="plastic_products",
        display_label="Molded Plastic Part — Normal Proxy Fixture",
        condition="normal",
        expected_defect_hint=None,
        base_rgb=(215, 224, 232),
        accent_rgb=(186, 198, 210),
    ),
    _SyntheticSpec(
        sample_id="synth-plastic_products-defective",
        product_family="plastic_products",
        display_label="Molded Plastic Part — Surface Stain Proxy Fixture",
        condition="defective",
        expected_defect_hint="stain",
        base_rgb=(215, 224, 232),
        accent_rgb=(186, 198, 210),
    ),
    _SyntheticSpec(
        sample_id="synth-electronic_pcbs-normal",
        product_family="electronic_pcbs",
        display_label="Electronic PCB — Clean Solder Traces Fixture",
        condition="normal",
        expected_defect_hint=None,
        base_rgb=(24, 96, 54),
        accent_rgb=(204, 172, 68),
    ),
    _SyntheticSpec(
        sample_id="synth-electronic_pcbs-defective",
        product_family="electronic_pcbs",
        display_label="Electronic PCB — Solder Defect / Missing Pad Fixture",
        condition="defective",
        expected_defect_hint="solder_defect",
        base_rgb=(24, 96, 54),
        accent_rgb=(204, 172, 68),
    ),
    _SyntheticSpec(
        sample_id="synth-textile_fabric-normal",
        product_family="textile_fabric",
        display_label="Woven Textile Fabric — Normal Weave Fixture",
        condition="normal",
        expected_defect_hint=None,
        base_rgb=(194, 184, 166),
        accent_rgb=(162, 152, 134),
    ),
    _SyntheticSpec(
        sample_id="synth-textile_fabric-defective",
        product_family="textile_fabric",
        display_label="Woven Textile Fabric — Tear / Broken Yarn Fixture",
        condition="defective",
        expected_defect_hint="tear",
        base_rgb=(194, 184, 166),
        accent_rgb=(162, 152, 134),
    ),
    _SyntheticSpec(
        sample_id="synth-bottles_packaging-normal",
        product_family="bottles_packaging",
        display_label="Packaging Bottle — Intact Neck & Label Fixture",
        condition="normal",
        expected_defect_hint=None,
        base_rgb=(198, 222, 236),
        accent_rgb=(60, 122, 172),
    ),
    _SyntheticSpec(
        sample_id="synth-bottles_packaging-defective",
        product_family="bottles_packaging",
        display_label="Packaging Bottle — Packaging Dent / Crack Fixture",
        condition="defective",
        expected_defect_hint="packaging_defect",
        base_rgb=(198, 222, 236),
        accent_rgb=(60, 122, 172),
    ),
)

_FIXTURE_MAP = {spec.sample_id: spec for spec in _SYNTHETIC_FIXTURES}


def list_product_family_coverages(settings: Settings) -> ProductFamiliesListOut:
    """Return all 6 configured product families with real disk counts & verified license status."""
    ensure_ai_model_importable(settings)
    from ai_model.datasets.public_catalog import build_six_family_coverage_report
    from ai_model.product_profiles import load_product_families

    ai_root = settings.AI_MODEL_ROOT.resolve()
    families = load_product_families(ai_root / "configs" / "product_families.yaml")
    coverages = build_six_family_coverage_report(ai_model_root=ai_root)

    out_items: list[ProductFamilyCoverageOut] = []
    for cov in coverages:
        fam_def = families[cov.product_family]
        out_items.append(
            ProductFamilyCoverageOut(
                family_id=cov.product_family,
                display_name=cov.display_name,
                category_aliases=fam_def.category_aliases,
                compatible_defect_classes=fam_def.compatible_defect_classes,
                default_critical_defect_types=fam_def.default_critical_defect_types,
                recommended_datasets=fam_def.recommended_datasets,
                patchcore_isolation_policy=fam_def.patchcore_isolation_policy,
                coverage_status=cov.coverage_status,
                local_image_count=cov.local_image_count,
                local_normal_image_count=cov.local_normal_image_count,
                local_defective_image_count=cov.local_defective_image_count,
                annotation_availability=cov.annotation_availability,
                yolo_readiness=cov.yolo_readiness,
                yolo_target_arch=cov.yolo_target_arch,
                patchcore_readiness=cov.patchcore_readiness,
                approved_yolo_models=cov.approved_yolo_models,
                approved_patchcore_models=cov.approved_patchcore_models,
                limitations=cov.limitations,
                dataset_sources=[
                    PublicDatasetSourceOut(**src.model_dump()) for src in cov.dataset_sources
                ],
            )
        )

    return ProductFamiliesListOut(
        policy="PUBLIC_DATASETS_ONLY_DEMO",
        yolo_target_arch="yolo26s",
        families=out_items,
    )


def _scan_downloaded_public_samples(
    settings: Settings,
    *,
    product_family: str | None = None,
) -> tuple[list[DemoSampleOut], dict[str, Path]]:
    """Discover real approved dataset samples if downloaded locally (never fakes real files)."""
    datasets_root = (settings.AI_MODEL_ROOT / "datasets" / "demo_public").resolve()
    if not datasets_root.is_dir():
        return [], {}

    prefix = settings.API_V1_PREFIX.rstrip("/")
    items: list[DemoSampleOut] = []
    paths: dict[str, Path] = {}

    for manifest_path in sorted(datasets_root.glob("*/sample_manifest.json")):
        try:
            meta = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        fam = str(meta.get("product_family", "")).strip().lower()
        if not fam or (product_family and fam != product_family):
            continue
        if not bool(meta.get("download_approved_by_user", False)):
            continue
        for entry in meta.get("samples") or []:
            rel = str(entry.get("relative_path", "")).strip()
            sample_id = str(entry.get("sample_id", "")).strip()
            if not rel or not sample_id:
                continue
            target = (manifest_path.parent / rel).resolve()
            if not target.is_relative_to(datasets_root) or not target.is_file():
                continue
            mime = mimetypes.guess_type(target.name)[0] or "image/png"
            cond = "defective" if entry.get("condition") == "defective" else "normal"
            items.append(
                DemoSampleOut(
                    sample_id=sample_id,
                    product_family=fam,
                    display_label=str(entry.get("display_label", target.name)),
                    condition=cond,
                    sample_origin="public_dataset_sample",
                    is_real_dataset=True,
                    dataset_source=meta.get("dataset_source"),
                    image_license=meta.get("image_license"),
                    filename=target.name,
                    mime_type=mime,
                    image_url=f"{prefix}/demo/samples/{sample_id}/image",
                    expected_defect_hint=entry.get("expected_defect_hint"),
                )
            )
            paths[sample_id] = target
    return items, paths


def list_demo_samples(
    settings: Settings,
    *,
    product_family: str | None = None,
) -> DemoSamplesCatalogOut:
    """List downloadable public dataset samples when present, plus explicitly labeled synthetic fixtures."""
    fam_filter = product_family.strip().lower() if product_family else None
    ensure_ai_model_importable(settings)
    from ai_model.product_profiles import load_product_families

    valid_families = set(
        load_product_families(settings.AI_MODEL_ROOT / "configs" / "product_families.yaml").keys()
    )
    if fam_filter and fam_filter not in valid_families:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message=f"Unknown product_family '{fam_filter}'. Valid families: {sorted(valid_families)}",
        )

    prefix = settings.API_V1_PREFIX.rstrip("/")
    real_samples, _ = _scan_downloaded_public_samples(settings, product_family=fam_filter)

    synth_samples: list[DemoSampleOut] = []
    for spec in _SYNTHETIC_FIXTURES:
        if fam_filter and spec.product_family != fam_filter:
            continue
        synth_samples.append(
            DemoSampleOut(
                sample_id=spec.sample_id,
                product_family=spec.product_family,
                display_label=spec.display_label,
                condition="defective" if spec.condition == "defective" else "normal",
                sample_origin="synthetic_demo_fixture",
                is_real_dataset=False,
                dataset_source=None,
                image_license="Synthetic generated in-memory PNG fixture (no external images)",
                filename=f"{spec.sample_id}.png",
                mime_type="image/png",
                image_url=f"{prefix}/demo/samples/{spec.sample_id}/image",
                expected_defect_hint=spec.expected_defect_hint,
            )
        )

    return DemoSamplesCatalogOut(
        policy="PUBLIC_DATASETS_ONLY_DEMO",
        disclaimer=(
            "Items with sample_origin='synthetic_demo_fixture' and is_real_dataset=false are "
            "programmatically generated demonstration images for workflow testing while public dataset "
            "downloads await explicit user license approval. They are NOT real industrial images."
        ),
        samples=[*real_samples, *synth_samples],
    )


def _render_synthetic_fixture_png(spec: _SyntheticSpec) -> bytes:
    """Render deterministic 256x256 visual inspection fixture for the requested product family."""
    img = Image.new("RGB", (256, 256), color=spec.base_rgb)
    draw = ImageDraw.Draw(img)

    # Family-distinct geometric surface pattern so demo UI renders clear industrial silhouettes.
    if spec.product_family == "electronic_pcbs":
        for x in range(28, 236, 34):
            draw.line([(x, 24), (x, 232)], fill=spec.accent_rgb, width=4)
            draw.ellipse([x - 6, 48, x + 6, 60], fill=spec.accent_rgb)
            draw.ellipse([x - 6, 196, x + 6, 208], fill=spec.accent_rgb)
    elif spec.product_family == "textile_fabric":
        for idx in range(0, 256, 16):
            draw.line([(idx, 0), (idx, 255)], fill=spec.accent_rgb, width=2)
            draw.line([(0, idx), (255, idx)], fill=spec.accent_rgb, width=2)
    elif spec.product_family == "bottles_packaging":
        draw.rounded_rectangle([72, 24, 184, 52], radius=8, fill=spec.accent_rgb)
        draw.rounded_rectangle([54, 54, 202, 236], radius=24, outline=spec.accent_rgb, width=6)
        draw.rectangle([72, 110, 184, 180], fill=(242, 246, 250))
    else:
        draw.rectangle([28, 28, 228, 228], outline=spec.accent_rgb, width=6)
        draw.ellipse([98, 98, 158, 158], outline=spec.accent_rgb, width=5)

    # Inject clean, clearly localized flaw when defective so test-double / pipeline smoke checks trigger.
    if spec.condition == "defective":
        draw.line([(68, 72), (188, 174)], fill=(212, 32, 32), width=8)
        draw.ellipse([116, 112, 156, 152], outline=(245, 196, 28), width=4)

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def get_demo_sample_image(settings: Settings, sample_id: str) -> tuple[bytes, str, str]:
    """Return safe image bytes, MIME type, and filename for an allowlisted demo sample."""
    _, real_paths = _scan_downloaded_public_samples(settings)
    if sample_id in real_paths:
        target = real_paths[sample_id]
        mime = mimetypes.guess_type(target.name)[0] or "image/png"
        return target.read_bytes(), mime, target.name

    spec = _FIXTURE_MAP.get(sample_id)
    if spec is None:
        raise AppError(
            status_code=404,
            code="DEMO_SAMPLE_NOT_FOUND",
            message=f"Demo sample '{sample_id}' does not exist.",
        )
    return _render_synthetic_fixture_png(spec), "image/png", f"{spec.sample_id}.png"
