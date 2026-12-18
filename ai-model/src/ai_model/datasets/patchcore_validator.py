"""Product-specific PatchCore dataset structure, purity, and manifest validation."""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Literal

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field

from ai_model.datasets.yolo_validator import (
    IMAGE_EXTENSIONS,
    DatasetLicenseMetadata,
    compute_dhash_64,
    hamming_distance_64,
)

PATCHCORE_SUBDIRS: tuple[str, ...] = (
    "train/good",
    "validation/good",
    "validation/defect",
    "test/good",
    "test/defect",
)


class PatchCoreImageEntry(BaseModel):
    relative_path: str
    normal_defect_status: Literal["good", "defect"]
    split: Literal["train", "validation", "test"]
    width: int | None = None
    height: int | None = None
    mask_relative_path: str | None = None


class PatchCoreDatasetManifest(BaseModel):
    """Per-product and per-view PatchCore dataset manifest per Section 5.1-5.2."""

    dataset_id: str = Field(min_length=1)
    dataset_version: str = Field(min_length=1)
    product_profile: str = Field(min_length=1)
    product_id: str | None = None
    product_family: str = Field(min_length=1)
    camera_view: str = Field(min_length=1)
    licenses: list[DatasetLicenseMetadata] = Field(..., min_length=1)
    entries: list[PatchCoreImageEntry] = Field(default_factory=list)


class PatchCoreDatasetReport(BaseModel):
    valid: bool
    dataset_dir: str
    split_counts: dict[str, int]
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def validate_patchcore_dataset(
    product_dataset_dir: Path,
    *,
    near_duplicate_max_hamming: int = 3,
) -> PatchCoreDatasetReport:
    """Ensure train/good contains ONLY defect-free images with zero split leakage."""
    root = product_dataset_dir.resolve()
    errors: list[str] = []
    warnings: list[str] = []

    manifest_path = root / "dataset_manifest.json"
    if not manifest_path.is_file():
        errors.append(f"Missing PatchCore dataset_manifest.json at {manifest_path}")
    else:
        try:
            manifest = PatchCoreDatasetManifest.model_validate_json(
                manifest_path.read_text(encoding="utf-8")
            )
            for entry in manifest.entries:
                if entry.split == "train" and entry.normal_defect_status != "good":
                    errors.append(
                        f"Defective entry '{entry.relative_path}' is strictly forbidden inside train/good."
                    )
            for lic in manifest.licenses:
                if not lic.commercial_use_allowed:
                    warnings.append(
                        f"Non-commercial license ({lic.source_name}: {lic.license_name}) — "
                        "not approved for commercial redistribution."
                    )
        except Exception as exc:
            errors.append(f"Invalid PatchCore dataset_manifest.json: {exc}")

    split_counts: dict[str, int] = {sub: 0 for sub in PATCHCORE_SUBDIRS}
    sha_to_split: dict[str, list[tuple[str, str]]] = {}
    dhash_entries: list[tuple[str, str, int]] = []

    # Guard against accidental train/defect folder or defect-named files in train/good.
    if (root / "train" / "defect").exists():
        errors.append("train/defect directory must NOT exist; training set must contain only normal images.")

    for subdir in PATCHCORE_SUBDIRS:
        folder = root / subdir
        if not folder.is_dir():
            errors.append(f"Missing PatchCore subdirectory: {subdir}")
            continue
        files = sorted(
            p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        )
        split_counts[subdir] = len(files)
        major_split = subdir.split("/", 1)[0]
        for img_path in files:
            rel_posix = img_path.relative_to(root).as_posix()
            lower_name = img_path.name.lower()
            if subdir == "train/good" and any(
                tok in lower_name for tok in ("defect", "crack", "scratch", "broken", "damaged")
            ):
                errors.append(
                    f"Suspicious defective filename '{rel_posix}' found inside normal train/good set."
                )
            try:
                with Image.open(img_path) as img:
                    img.verify()
                sha = _sha256_file(img_path)
                sha_to_split.setdefault(sha, []).append((major_split, rel_posix))
                dh = compute_dhash_64(img_path)
                dhash_entries.append((major_split, rel_posix, dh))
            except (UnidentifiedImageError, OSError, ValueError) as exc:
                errors.append(f"Corrupt PatchCore image {rel_posix}: {exc}")

    for sha, recs in sha_to_split.items():
        splits = sorted({s for s, _ in recs})
        if len(splits) > 1:
            errors.append(
                f"Duplicate image leakage across PatchCore splits {splits}: {[p for _, p in recs]}"
            )

    for i in range(len(dhash_entries)):
        s1, p1, h1 = dhash_entries[i]
        for j in range(i + 1, len(dhash_entries)):
            s2, p2, h2 = dhash_entries[j]
            if s1 == s2:
                continue
            dist = hamming_distance_64(h1, h2)
            if dist <= near_duplicate_max_hamming:
                warnings.append(
                    f"Visually similar images across PatchCore splits (dHash dist={dist}) "
                    f"for {s1} ({p1}) and {s2} ({p2}); confirm distinct capture sessions/units."
                )

    if split_counts["train/good"] < 5:
        warnings.append(
            f"train/good has only {split_counts['train/good']} images; "
            "normal variation coverage may be insufficient."
        )

    return PatchCoreDatasetReport(
        valid=len(errors) == 0,
        dataset_dir=str(root),
        split_counts=split_counts,
        errors=errors,
        warnings=warnings,
    )
