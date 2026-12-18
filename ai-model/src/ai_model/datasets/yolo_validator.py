"""YOLO dataset manifest verification, bounding-box validation, class balance, and leakage checks."""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
import yaml
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field

from ai_model.taxonomy import validate_classes_for_product_family

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
SPLITS = ("train", "val", "test")


class DatasetLicenseMetadata(BaseModel):
    """Explicit licensing & provenance record required before dataset ingestion."""

    source_name: str = Field(min_length=1)
    source_url: str = Field(min_length=1)
    license_name: str = Field(min_length=1)
    commercial_use_allowed: bool
    attribution_required: bool = True
    usage_notes: str | None = None


class YoloSplitMetadata(BaseModel):
    """Optional session/batch provenance per image path relative to dataset root."""

    product_profile: str | None = None
    batch_id: str | None = None
    capture_session: str | None = None


class YoloDatasetManifest(BaseModel):
    """Manifest describing a YOLO dataset (`dataset_manifest.json`)."""

    dataset_id: str = Field(min_length=1)
    dataset_version: str = Field(min_length=1)
    product_family: str = Field(min_length=1)
    product_profiles: list[str] = Field(default_factory=list)
    defect_classes: dict[int, str]
    split_strategy: str = Field(min_length=1)
    licenses: list[DatasetLicenseMetadata] = Field(..., min_length=1)
    sample_provenance: dict[str, YoloSplitMetadata] = Field(default_factory=dict)


class YoloValidationReport(BaseModel):
    """Structured QA report emitted by validate_yolo_dataset."""

    valid: bool
    dataset_dir: str
    split_image_counts: dict[str, int]
    split_box_counts: dict[str, int]
    class_distribution: dict[str, dict[str, int]]
    imbalance_ratio: float | None
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    duplicate_leakage_pairs: list[dict[str, Any]] = Field(default_factory=list)
    near_duplicate_leakage_pairs: list[dict[str, Any]] = Field(default_factory=list)
    session_leakage_overlaps: list[str] = Field(default_factory=list)


def compute_dhash_64(image_path: Path) -> int:
    """Compute a deterministic 64-bit difference hash for near-duplicate leakage detection."""
    with Image.open(image_path) as img:
        gray = ImageOps.exif_transpose(img).convert("L").resize((9, 8), Image.Resampling.BILINEAR)
        arr = np.asarray(gray, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = diff.flatten()
    h = 0
    for idx, bit in enumerate(bits):
        if bit:
            h |= 1 << idx
    return h


def hamming_distance_64(a: int, b: int) -> int:
    """Return Hamming distance between two 64-bit dHash integers."""
    return (a ^ b).bit_count()


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def validate_yolo_dataset(
    dataset_dir: Path,
    *,
    near_duplicate_max_hamming: int = 4,
    min_instances_warning: int = 10,
) -> YoloValidationReport:
    """Validate YOLO structure, licenses, annotations, class balance, and split leakage."""
    root = dataset_dir.resolve()
    errors: list[str] = []
    warnings: list[str] = []

    data_yaml_path = root / "data.yaml"
    manifest_path = root / "dataset_manifest.json"
    if not data_yaml_path.is_file():
        errors.append(f"Missing required data.yaml at {data_yaml_path}")
    if not manifest_path.is_file():
        errors.append(f"Missing required dataset_manifest.json at {manifest_path}")

    manifest: YoloDatasetManifest | None = None
    if manifest_path.is_file():
        try:
            manifest = YoloDatasetManifest.model_validate_json(
                manifest_path.read_text(encoding="utf-8")
            )
            family_warnings = validate_classes_for_product_family(
                manifest.product_family,
                list(manifest.defect_classes.values()),
            )
            warnings.extend(family_warnings)
            for lic in manifest.licenses:
                if not lic.commercial_use_allowed:
                    warnings.append(
                        f"Non-commercial license recorded ({lic.source_name}: {lic.license_name}); "
                        "commercial deployment prohibited without separate permission."
                    )
        except Exception as exc:
            errors.append(f"Invalid dataset_manifest.json: {exc}")

    yaml_names: dict[int, str] = {}
    if data_yaml_path.is_file():
        try:
            raw_yaml = yaml.safe_load(data_yaml_path.read_text(encoding="utf-8")) or {}
            names = raw_yaml.get("names", {})
            if isinstance(names, list):
                yaml_names = {idx: str(name) for idx, name in enumerate(names)}
            elif isinstance(names, dict):
                yaml_names = {int(k): str(v) for k, v in names.items()}
            else:
                errors.append("data.yaml 'names' must be a list or integer-keyed mapping.")
            if manifest is not None and yaml_names != manifest.defect_classes:
                errors.append("data.yaml 'names' does not match dataset_manifest.json 'defect_classes'.")
        except Exception as exc:
            errors.append(f"Invalid data.yaml: {exc}")

    split_image_counts: dict[str, int] = {s: 0 for s in SPLITS}
    split_box_counts: dict[str, int] = {s: 0 for s in SPLITS}
    class_dist: dict[str, dict[str, int]] = {s: {} for s in SPLITS}
    total_class_counter: Counter[int] = Counter()

    sha_index: dict[str, list[tuple[str, str]]] = {}
    dhash_records: list[tuple[str, str, int]] = []
    session_sets: dict[str, set[str]] = {s: set() for s in SPLITS}

    valid_class_ids = set(yaml_names.keys())
    if not valid_class_ids and manifest is not None:
        valid_class_ids = set(manifest.defect_classes.keys())

    for split in SPLITS:
        img_dir = root / "images" / split
        lbl_dir = root / "labels" / split
        if not img_dir.is_dir():
            errors.append(f"Missing directory: images/{split}")
            continue
        if not lbl_dir.is_dir():
            errors.append(f"Missing directory: labels/{split}")
            continue

        split_counter: Counter[int] = Counter()
        image_files = sorted(
            p for p in img_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        )
        image_stems = {p.relative_to(img_dir).with_suffix("") for p in image_files}

        # Check orphan label files with no matching image.
        label_files = sorted(p for p in lbl_dir.rglob("*.txt") if p.is_file())
        for lbl_path in label_files:
            rel_stem = lbl_path.relative_to(lbl_dir).with_suffix("")
            if rel_stem not in image_stems:
                errors.append(f"Orphan label without matching image: labels/{split}/{rel_stem}.txt")

        for img_path in image_files:
            rel_posix = img_path.relative_to(root).as_posix()
            split_image_counts[split] += 1

            # Decode verification & perceptual/SHA hashing.
            try:
                with Image.open(img_path) as img:
                    img.verify()
                sha = _sha256_file(img_path)
                sha_index.setdefault(sha, []).append((split, rel_posix))
                dh = compute_dhash_64(img_path)
                dhash_records.append((split, rel_posix, dh))
            except (UnidentifiedImageError, OSError, ValueError) as exc:
                errors.append(f"Corrupt or unreadable image {rel_posix}: {exc}")
                continue

            if manifest is not None and rel_posix in manifest.sample_provenance:
                prov = manifest.sample_provenance[rel_posix]
                for tag_name, tag_val in (
                    ("batch", prov.batch_id),
                    ("session", prov.capture_session),
                ):
                    if tag_val:
                        session_sets[split].add(f"{tag_name}:{tag_val}")

            lbl_rel = img_path.relative_to(img_dir).with_suffix(".txt")
            lbl_path = lbl_dir / lbl_rel
            if not lbl_path.is_file():
                errors.append(f"Missing label file for image: {rel_posix}")
                continue

            lines = [ln.strip() for ln in lbl_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
            if not lines:
                # Negative (defect-free) image is allowed cleanly in YOLO if intentional; track info.
                continue

            for line_no, line in enumerate(lines, start=1):
                parts = line.split()
                if len(parts) != 5:
                    errors.append(
                        f"Malformed YOLO annotation {lbl_path.relative_to(root).as_posix()}:{line_no} "
                        "(expected 5 whitespace tokens)."
                    )
                    continue
                try:
                    cls_id = int(parts[0])
                    cx, cy, bw, bh = [float(x) for x in parts[1:]]
                except ValueError:
                    errors.append(
                        f"Non-numeric YOLO annotation {lbl_path.relative_to(root).as_posix()}:{line_no}"
                    )
                    continue

                if valid_class_ids and cls_id not in valid_class_ids:
                    errors.append(
                        f"Out-of-range class_id={cls_id} in {lbl_path.relative_to(root).as_posix()}:{line_no}"
                    )
                    continue

                if not (0.0 <= cx <= 1.0 and 0.0 <= cy <= 1.0 and 0.0 < bw <= 1.0 and 0.0 < bh <= 1.0):
                    errors.append(
                        f"Out-of-bounds YOLO bbox in {lbl_path.relative_to(root).as_posix()}:{line_no}: {line}"
                    )
                    continue

                if (cx - bw / 2.0) < -0.001 or (cx + bw / 2.0) > 1.001 or (cy - bh / 2.0) < -0.001 or (cy + bh / 2.0) > 1.001:
                    errors.append(
                        f"BBox exceeds [0, 1] image frame in {lbl_path.relative_to(root).as_posix()}:{line_no}"
                    )
                    continue

                split_counter[cls_id] += 1
                total_class_counter[cls_id] += 1
                split_box_counts[split] += 1

        class_dist[split] = {
            yaml_names.get(k, f"class_{k}"): int(v) for k, v in sorted(split_counter.items())
        }

    # Exact duplicate leakage check across splits
    dup_pairs: list[dict[str, Any]] = []
    for sha, entries in sha_index.items():
        distinct_splits = sorted({s for s, _ in entries})
        if len(distinct_splits) > 1:
            dup_pairs.append({"sha256": sha, "entries": entries})
            errors.append(
                f"Exact duplicate image leakage across splits {distinct_splits}: "
                f"{[p for _, p in entries]}"
            )

    # Near-duplicate leakage check across distinct splits via 64-bit dHash
    near_dup_pairs: list[dict[str, Any]] = []
    n_rec = len(dhash_records)
    for i in range(n_rec):
        split_a, path_a, hash_a = dhash_records[i]
        for j in range(i + 1, n_rec):
            split_b, path_b, hash_b = dhash_records[j]
            if split_a == split_b:
                continue
            dist = hamming_distance_64(hash_a, hash_b)
            if dist <= near_duplicate_max_hamming:
                near_dup_pairs.append(
                    {
                        "split_a": split_a,
                        "path_a": path_a,
                        "split_b": split_b,
                        "path_b": path_b,
                        "hamming_distance": dist,
                    }
                )
                errors.append(
                    f"Near-duplicate image leakage (dHash dist={dist}) across "
                    f"'{split_a}' ({path_a}) and '{split_b}' ({path_b})."
                )

    # Batch/session overlap check
    session_overlaps: list[str] = []
    for i, s1 in enumerate(SPLITS):
        for s2 in SPLITS[i + 1 :]:
            shared = sorted(session_sets[s1] & session_sets[s2])
            for tag in shared:
                msg = f"Shared batch/capture session '{tag}' across splits '{s1}' and '{s2}'."
                session_overlaps.append(msg)
                errors.append(msg)

    # Class imbalance analysis
    imbalance_ratio: float | None = None
    nonzero_counts = [c for c in total_class_counter.values() if c > 0]
    if nonzero_counts:
        min_c, max_c = min(nonzero_counts), max(nonzero_counts)
        imbalance_ratio = round(max_c / float(min_c), 2)
        if imbalance_ratio >= 5.0:
            warnings.append(f"High class imbalance detected across classes (ratio {imbalance_ratio}:1).")
        for cls_id in valid_class_ids:
            cnt = total_class_counter.get(cls_id, 0)
            name = yaml_names.get(cls_id, f"class_{cls_id}")
            if cnt < min_instances_warning:
                warnings.append(f"Low sample count for class '{name}' ({cnt} instances).")

    return YoloValidationReport(
        valid=len(errors) == 0,
        dataset_dir=str(root),
        split_image_counts=split_image_counts,
        split_box_counts=split_box_counts,
        class_distribution=class_dist,
        imbalance_ratio=imbalance_ratio,
        errors=errors,
        warnings=warnings,
        duplicate_leakage_pairs=dup_pairs,
        near_duplicate_leakage_pairs=near_dup_pairs,
        session_leakage_overlaps=session_overlaps,
    )
