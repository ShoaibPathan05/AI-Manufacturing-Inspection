"""Public dataset license catalog and honest 6-family coverage inspector."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field

from ai_model.datasets.yolo_validator import IMAGE_EXTENSIONS
from ai_model.product_profiles import load_product_families
from ai_model.registry import MultiProductModelRegistry

DEFAULT_PUBLIC_DATASETS_YAML = (
    Path(__file__).resolve().parents[3] / "configs" / "public_datasets_registry.yaml"
)


class PublicDatasetRecord(BaseModel):
    """Audited dataset provenance and license compliance metadata."""

    dataset_key: str
    display_name: str
    original_publisher: str
    download_url: str
    image_license: str
    annotation_license: str
    attribution_requirements: str
    commercial_restrictions: str
    redistribution_restrictions: str
    model_training_permission: str
    verified_date: str
    license_verified: bool
    commercial_use_allowed: bool
    download_approved_by_user: bool = False
    annotation_type: str
    product_families: list[str] = Field(default_factory=list)
    reference_normal_count: int | None = None
    reference_defect_count: int | None = None
    reference_total_count: int | None = None
    subset_notes: str | None = None


class FamilyDatasetCoverage(BaseModel):
    """Honest per-family coverage report backed by disk inspection + registry state."""

    product_family: str
    display_name: str
    coverage_status: str
    dataset_sources: list[PublicDatasetRecord] = Field(default_factory=list)
    local_image_count: int = 0
    local_normal_image_count: int = 0
    local_defective_image_count: int = 0
    annotation_availability: str
    yolo_readiness: str
    yolo_target_arch: str = "yolo26s"
    patchcore_readiness: str
    approved_yolo_models: list[str] = Field(default_factory=list)
    approved_patchcore_models: list[str] = Field(default_factory=list)
    limitations: str


def load_public_datasets_catalog(
    yaml_path: Path | None = None,
) -> tuple[dict[str, PublicDatasetRecord], dict[str, dict[str, Any]]]:
    """Load verified dataset license records & per-family baseline statuses."""
    target = yaml_path or DEFAULT_PUBLIC_DATASETS_YAML
    if not target.is_file():
        return {}, {}
    raw = yaml.safe_load(target.read_text(encoding="utf-8")) or {}
    datasets: dict[str, PublicDatasetRecord] = {}
    for key, body in (raw.get("datasets") or {}).items():
        if isinstance(body, dict):
            datasets[str(key)] = PublicDatasetRecord(dataset_key=str(key), **body)
    defaults = raw.get("family_coverage_defaults") or {}
    return datasets, defaults


def _count_local_dataset_images(ai_model_root: Path, product_family: str) -> tuple[int, int, int]:
    """Count actually present local images matching product_family from manifests on disk."""
    datasets_root = ai_model_root / "datasets"
    if not datasets_root.is_dir():
        return 0, 0, 0

    total = normal = defective = 0
    # Scan PatchCore per-product manifests matching this family.
    pc_root = datasets_root / "patchcore"
    if pc_root.is_dir():
        for manifest_path in pc_root.glob("*/dataset_manifest.json"):
            try:
                text = manifest_path.read_text(encoding="utf-8")
                import json

                meta = json.loads(text)
            except Exception:
                continue
            if str(meta.get("product_family", "")).lower() != product_family:
                continue
            ds_dir = manifest_path.parent
            for sub in ("train/good", "validation/good", "test/good"):
                sub_dir = ds_dir / sub
                if sub_dir.is_dir():
                    cnt = sum(
                        1 for p in sub_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
                    )
                    normal += cnt
                    total += cnt
            for sub in ("validation/defect", "test/defect"):
                sub_dir = ds_dir / sub
                if sub_dir.is_dir():
                    cnt = sum(
                        1 for p in sub_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
                    )
                    defective += cnt
                    total += cnt

    # Scan YOLO manifests matching this family.
    yolo_root = datasets_root / "yolo"
    if yolo_root.is_dir():
        for manifest_path in yolo_root.glob("*/dataset_manifest.json"):
            try:
                import json

                meta = json.loads(manifest_path.read_text(encoding="utf-8"))
            except Exception:
                continue
            if str(meta.get("product_family", "")).lower() != product_family:
                continue
            ds_dir = manifest_path.parent
            for split in ("train", "val", "test"):
                img_dir = ds_dir / "images" / split
                lbl_dir = ds_dir / "labels" / split
                if not img_dir.is_dir():
                    continue
                for img_path in img_dir.rglob("*"):
                    if not (img_path.is_file() and img_path.suffix.lower() in IMAGE_EXTENSIONS):
                        continue
                    total += 1
                    lbl_path = lbl_dir / img_path.relative_to(img_dir).with_suffix(".txt")
                    if lbl_path.is_file() and lbl_path.read_text(encoding="utf-8").strip():
                        defective += 1
                    else:
                        normal += 1
    return total, normal, defective


def build_six_family_coverage_report(
    *,
    ai_model_root: Path | None = None,
) -> list[FamilyDatasetCoverage]:
    """Build exact, honest 6-family dataset & model coverage status from configs + manifests + disk."""
    root = (ai_model_root or DEFAULT_PUBLIC_DATASETS_YAML.parents[1]).resolve()
    families = load_product_families(root / "configs" / "product_families.yaml")
    catalog, defaults = load_public_datasets_catalog(root / "configs" / "public_datasets_registry.yaml")
    manifests = MultiProductModelRegistry(manifests_dir=root / "manifests").list_manifests()

    report: list[FamilyDatasetCoverage] = []
    for fam_id, fam_def in families.items():
        fam_default = defaults.get(fam_id, {})
        source_keys = fam_default.get("primary_datasets") or []
        sources = [catalog[k] for k in source_keys if k in catalog]

        tot, norm, defect = _count_local_dataset_images(root, fam_id)
        approved_yolo = [
            f"{m.model_id}:{m.model_version}"
            for m in manifests
            if m.model_type == "yolo_known_defect"
            and m.status == "approved"
            and fam_id in m.product_families
        ]
        approved_pc = [
            f"{m.model_id}:{m.model_version}"
            for m in manifests
            if m.model_type == "patchcore_anomaly"
            and m.status == "approved"
            and fam_id in m.product_families
        ]

        if fam_default.get("coverage_status") == "PROXY_ONLY":
            # Families whose only approved local data is an industrial proxy (e.g. BTAD /
            # VisA capsules for plastic_products) must never be promoted to real coverage.
            cov_status = "PROXY_ONLY"
        elif approved_yolo and approved_pc and tot > 0:
            cov_status = "REAL_DATASET_AND_MODELS_READY"
        elif tot > 0:
            cov_status = "REAL_DATASET_PRESENT_PENDING_TRAINING"
        else:
            cov_status = str(fam_default.get("coverage_status", "DATASET_BLOCKED"))

        report.append(
            FamilyDatasetCoverage(
                product_family=fam_id,
                display_name=fam_def.display_name,
                coverage_status=cov_status,
                dataset_sources=sources,
                local_image_count=tot,
                local_normal_image_count=norm,
                local_defective_image_count=defect,
                annotation_availability=", ".join(
                    sorted({s.annotation_type for s in sources})
                )
                or "none",
                yolo_readiness=str(
                    fam_default.get("yolo_annotation_readiness", "DATASET_BLOCKED")
                ),
                patchcore_readiness=str(
                    fam_default.get("patchcore_readiness", "DATASET_BLOCKED")
                ),
                approved_yolo_models=approved_yolo,
                approved_patchcore_models=approved_pc,
                limitations=str(fam_default.get("limitations", "No local dataset verified yet.")),
            )
        )
    return report
