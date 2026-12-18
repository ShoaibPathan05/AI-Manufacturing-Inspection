"""Approved public dataset verification, attribution preservation, and leakage-free splitting.

Covers ONLY the three user-approved public datasets:
1. VisA (CC BY 4.0) -> electronic_pcbs (pcb1..pcb4) + capsules proxy + justified mask-to-bbox YOLO26s set
2. BTAD (CC BY-SA 4.0) -> plastic_products (PROXY_ONLY per-product isolated 01/02/03 PatchCore sets)
3. Plastic Shampoo Bottle (CC BY 4.0) -> bottles_packaging native bbox YOLO26s set (+ plastic container proxy)
"""

from __future__ import annotations

import csv
import hashlib
import json
import shutil
import tarfile
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import yaml
from PIL import Image, ImageOps

from ai_model.datasets.mask_converter import MaskConversionPolicy, mask_to_yolo_bboxes
from ai_model.datasets.patchcore_validator import PatchCoreDatasetManifest, validate_patchcore_dataset
from ai_model.datasets.yolo_validator import (
    IMAGE_EXTENSIONS,
    DatasetLicenseMetadata,
    YoloDatasetManifest,
    compute_dhash_64,
    hamming_distance_64,
    validate_yolo_dataset,
)

SHAMPOO_BOTTLE_EXPECTED_SHA256 = "530f60bbc145c839b143542ec3793024792393067c87879d52e8f9c769f18506"

SHAMPOO_BOTTLE_CLASS_MAP: dict[str, tuple[int, str]] = {
    "adhesion_marg": (0, "packaging_defect"),
    "adhesion_unacc": (1, "packaging_defect"),
    "dents_marg": (2, "dent"),
    "dents_unacc": (3, "dent"),
    "scuff_marg": (4, "scratch"),
    "scuff_unacc": (5, "scratch"),
    "pob_marg": (6, "stain"),
    "pob_unacc": (7, "stain"),
    "tear_marg": (8, "tear"),
    "tear_unacc": (9, "tear"),
}


@dataclass(frozen=True, slots=True)
class PreparationSummary:
    """Verified disk counts and QA summary after preparing a dataset."""

    dataset_key: str
    product_family: str
    prepared_dirs: list[str]
    total_valid_images: int
    corrupt_images_skipped: int
    yolo_images_by_split: dict[str, int]
    yolo_boxes_by_split: dict[str, int]
    patchcore_profiles: dict[str, dict[str, int]]
    attribution_file: str
    validation_passed: bool
    notes: list[str]


def compute_sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest().lower()


def verify_image_file(path: Path) -> tuple[bool, tuple[int, int] | None]:
    """Verify image integrity by decoding full pixel payload via Pillow."""
    try:
        with Image.open(path) as img:
            img.verify()
        with Image.open(path) as img:
            rgb = ImageOps.exif_transpose(img).convert("RGB")
            w, h = rgb.size
            if w <= 0 or h <= 0:
                return False, None
            return True, (w, h)
    except Exception:
        return False, None


def _write_attribution_file(target_dir: Path, *, title: str, url: str, license_name: str, citation: str, extra: str = "") -> Path:
    target_dir.mkdir(parents=True, exist_ok=True)
    attr_path = target_dir / "ATTRIBUTION_AND_LICENSE.txt"
    text = (
        f"Dataset: {title}\n"
        f"Source URL: {url}\n"
        f"License: {license_name}\n"
        f"Required Attribution / Citation:\n{citation}\n"
    )
    if extra:
        text += f"\nNotes:\n{extra}\n"
    attr_path.write_text(text, encoding="utf-8")
    return attr_path


def _deterministic_three_way_indices(n: int, *, train_frac: float = 0.70, val_frac: float = 0.15) -> tuple[list[int], list[int], list[int]]:
    if n <= 0:
        return [], [], []
    if n == 1:
        return [0], [], []
    if n == 2:
        return [0], [1], []
    n_train = max(1, int(round(n * train_frac)))
    n_val = max(1, int(round(n * val_frac)))
    if n_train + n_val >= n:
        n_train = max(1, n - 2)
        n_val = 1
    idxs = list(range(n))
    return idxs[:n_train], idxs[n_train : n_train + n_val], idxs[n_train + n_val :]


def _deterministic_two_way_indices(n: int) -> tuple[list[int], list[int]]:
    if n <= 0:
        return [], []
    if n == 1:
        return [0], []
    mid = max(1, n // 2)
    return list(range(0, mid)), list(range(mid, n))


def safe_extract_archive(archive_path: Path, dest_dir: Path) -> None:
    """Extract .tar or .zip safely with path-traversal checks (never accepts .. escape)."""
    archive_path = Path(archive_path).resolve()
    dest_dir = Path(dest_dir).resolve()
    dest_dir.mkdir(parents=True, exist_ok=True)
    name = archive_path.name.lower()

    if name.endswith(".tar") or name.endswith(".tar.gz") or name.endswith(".tgz"):
        with tarfile.open(archive_path, "r:*") as tf:
            for member in tf.getmembers():
                member_target = (dest_dir / member.name).resolve()
                if not member_target.is_relative_to(dest_dir):
                    raise ValueError(f"Unsafe tar member path: {member.name}")
            tf.extractall(dest_dir)
    elif name.endswith(".zip"):
        with zipfile.ZipFile(archive_path, "r") as zf:
            for info in zf.infolist():
                member_target = (dest_dir / info.filename).resolve()
                if not member_target.is_relative_to(dest_dir):
                    raise ValueError(f"Unsafe zip member path: {info.filename}")
            zf.extractall(dest_dir)
    elif name.endswith(".rar"):
        import subprocess

        # Try system 7z, unrar, or bsdtar cleanly without shell injection.
        for tool in ("7z", "unrar", "bsdtar"):
            exe = shutil.which(tool)
            if exe is None:
                continue
            if tool == "7z":
                res = subprocess.run([exe, "x", "-y", f"-o{dest_dir}", str(archive_path)], capture_output=True, text=True)
            elif tool == "unrar":
                res = subprocess.run([exe, "x", "-o+", str(archive_path), str(dest_dir)], capture_output=True, text=True)
            else:
                res = subprocess.run([exe, "-xf", str(archive_path), "-C", str(dest_dir)], capture_output=True, text=True)
            if res.returncode == 0:
                return
        raise RuntimeError(
            f"Cannot extract RAR archive '{archive_path}': no 7z/unrar/rar-capable extractor found. "
            "Extract it manually with 7-Zip/WinRAR into a folder and pass the extracted path."
        )
    else:
        raise ValueError(f"Unsupported archive format: {archive_path}")


def _copy_if_valid_dedup(
    src_dst_pairs: list[tuple[Path, Path]],
    *,
    seen_sha_by_split: dict[str, set[str]],
    split_name: str,
) -> tuple[list[tuple[Path, Path]], int]:
    """Deduplicate cross-split SHA-256 exact matches so identical images never leak.

    dHash equality alone is not treated as duplication here: low-detail product photos
    (e.g., plain BTAD backgrounds) collide in 64-bit dHash while being distinct captures.
    Near-duplicate visual similarity remains a non-blocking validator warning.
    """
    kept: list[tuple[Path, Path]] = []
    corrupt = 0
    seen_other_sha = {h for s, hs in seen_sha_by_split.items() if s != split_name for h in hs}

    for src, dst in src_dst_pairs:
        ok, _ = verify_image_file(src)
        if not ok:
            corrupt += 1
            continue
        sha = compute_sha256_file(src)
        if sha in seen_other_sha:
            continue
        seen_sha_by_split.setdefault(split_name, set()).add(sha)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        kept.append((src, dst))
    return kept, corrupt


def prune_cross_split_near_duplicates(
    yolo_dir: Path,
    *,
    max_hamming: int = 4,
) -> dict[str, int]:
    """Remove val/test images that are near-duplicate (dHash Hamming <= threshold) of another split.

    The YOLO validator treats near-duplicate cross-split images as leakage errors. Splits are
    processed train -> val -> test so train stays intact while later splits drop any image
    visually matching a retained image from a different split. Matching label files are deleted
    with the image so no orphan labels remain.
    """
    root = Path(yolo_dir).resolve()
    removed: dict[str, int] = {"train": 0, "val": 0, "test": 0}
    kept_hashes: dict[str, list[int]] = {"train": [], "val": [], "test": []}
    for split in ("train", "val", "test"):
        img_dir = root / "images" / split
        lbl_dir = root / "labels" / split
        if not img_dir.is_dir():
            continue
        images = sorted(
            p for p in img_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        )
        for img_path in images:
            dh = compute_dhash_64(img_path)
            leaked = any(
                hamming_distance_64(dh, other_hash) <= max_hamming
                for other_split, hashes in kept_hashes.items()
                if other_split != split
                for other_hash in hashes
            )
            if leaked:
                img_path.unlink()
                lbl_path = lbl_dir / img_path.relative_to(img_dir).with_suffix(".txt")
                if lbl_path.is_file():
                    lbl_path.unlink()
                removed[split] += 1
                continue
            kept_hashes[split].append(dh)
    return removed


def _recount_yolo_dir(yolo_dir: Path) -> tuple[dict[str, int], dict[str, int]]:
    """Recount images and non-empty label boxes per split directly from disk."""
    counts: dict[str, int] = {}
    box_counts: dict[str, int] = {}
    for split in ("train", "val", "test"):
        img_dir = yolo_dir / "images" / split
        lbl_dir = yolo_dir / "labels" / split
        images = sorted(
            p for p in img_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        ) if img_dir.is_dir() else []
        counts[split] = len(images)
        boxes = 0
        for img_path in images:
            lbl_path = lbl_dir / img_path.relative_to(img_dir).with_suffix(".txt")
            if lbl_path.is_file():
                boxes += sum(1 for ln in lbl_path.read_text(encoding="utf-8").splitlines() if ln.strip())
        box_counts[split] = boxes
    return counts, box_counts


def prepare_btad_dataset(
    *,
    btad_root: Path,
    patchcore_out_root: Path,
    dataset_version: str = "btad-v1",
) -> PreparationSummary:
    """Prepare strictly isolated per-product BTAD PatchCore directories (plastic_products PROXY_ONLY).

    Note: BTAD images represent BeanTech industrial products (01, 02, 03) used strictly as an
    industrial anomaly proxy under CC BY-SA 4.0; never treated as YOLO classification bounding boxes.
    """
    root = Path(btad_root).resolve()
    if (root / "BTech_Dataset_transformed").is_dir():
        root = (root / "BTech_Dataset_transformed").resolve()

    pc_root = Path(patchcore_out_root).resolve()
    prepared_dirs: list[str] = []
    profile_stats: dict[str, dict[str, int]] = {}
    total_valid = 0
    corrupt_total = 0
    notes: list[str] = [
        "BTAD products 01, 02, 03 isolated strictly into separate PatchCore directories (PROXY_ONLY for plastic_products).",
        "YOLO training skipped for BTAD: industrial anomaly masks lack domain defect class labels (never invent boxes from labels).",
    ]

    for prod in ("01", "02", "03"):
        pdir = root / prod
        if not pdir.is_dir():
            continue
        train_ok = sorted(
            p for p in (pdir / "train" / "ok").rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        ) if (pdir / "train" / "ok").is_dir() else []
        test_ok = sorted(
            p for p in (pdir / "test" / "ok").rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        ) if (pdir / "test" / "ok").is_dir() else []
        test_ko = sorted(
            p for p in (pdir / "test" / "ko").rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        ) if (pdir / "test" / "ko").is_dir() else []
        gt_ko_dir = pdir / "ground_truth" / "ko"

        val_ok_idx, eval_ok_idx = _deterministic_two_way_indices(len(test_ok))
        val_ko_idx, eval_ko_idx = _deterministic_two_way_indices(len(test_ko))

        profile_name = f"btad_{prod}__top_down"
        out_dir = pc_root / profile_name
        if out_dir.exists():
            shutil.rmtree(out_dir)

        seen_sha: dict[str, set[str]] = {}
        tr_kept, c1 = _copy_if_valid_dedup(
            [(p, out_dir / "train" / "good" / p.name) for p in train_ok],
            seen_sha_by_split=seen_sha,
            split_name="train",
        )
        vg_kept, c2 = _copy_if_valid_dedup(
            [(test_ok[i], out_dir / "validation" / "good" / test_ok[i].name) for i in val_ok_idx],
            seen_sha_by_split=seen_sha,
            split_name="validation",
        )
        tg_kept, c3 = _copy_if_valid_dedup(
            [(test_ok[i], out_dir / "test" / "good" / test_ok[i].name) for i in eval_ok_idx],
            seen_sha_by_split=seen_sha,
            split_name="test",
        )

        # Copy defective images + matching pixel ground-truth masks cleanly.
        vd_pairs: list[tuple[Path, Path]] = [(test_ko[i], out_dir / "validation" / "defect" / test_ko[i].name) for i in val_ko_idx]
        td_pairs: list[tuple[Path, Path]] = [(test_ko[i], out_dir / "test" / "defect" / test_ko[i].name) for i in eval_ko_idx]
        vd_kept, c4 = _copy_if_valid_dedup(vd_pairs, seen_sha_by_split=seen_sha, split_name="validation")
        td_kept, c5 = _copy_if_valid_dedup(td_pairs, seen_sha_by_split=seen_sha, split_name="test")

        for split_label, kept_list in (("validation", vd_kept), ("test", td_kept)):
            for src_img, _ in kept_list:
                # BTAD GT mask matches image stem (.png)
                cand_mask = gt_ko_dir / f"{src_img.stem}.png"
                if not cand_mask.is_file():
                    cand_mask = gt_ko_dir / src_img.name
                if cand_mask.is_file():
                    mask_dst = out_dir / "ground_truth" / split_label / "defect" / f"{src_img.stem}.png"
                    mask_dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(cand_mask, mask_dst)

        corrupt_total += c1 + c2 + c3 + c4 + c5
        profile_valid = len(tr_kept) + len(vg_kept) + len(tg_kept) + len(vd_kept) + len(td_kept)
        total_valid += profile_valid

        manifest = PatchCoreDatasetManifest(
            dataset_id=f"btad_{prod}",
            dataset_version=f"{dataset_version}-{prod}",
            product_family="plastic_products",
            product_profile=f"btad_{prod}",
            camera_view="top_down",
            normal_only_train=True,
            licenses=[
                DatasetLicenseMetadata(
                    source_name=f"BTAD Product {prod} (BeanTech Anomaly Detection)",
                    source_url="https://avires.dimi.uniud.it/papers/btad/btad.zip",
                    license_name="CC BY-SA 4.0",
                    commercial_use_allowed=True,
                    attribution_text="Cite Mishra et al. ISIE 2021 (VT-ADL) and credit BeanTech s.r.l.",
                )
            ],
            notes="PROXY_ONLY for plastic_products; train/good contains strictly defect-free BTAD 'ok' images.",
        )
        (out_dir / "dataset_manifest.json").write_text(manifest.model_dump_json(indent=2), encoding="utf-8")
        _write_attribution_file(
            out_dir,
            title=f"BTAD (BeanTech Anomaly Detection) - Product {prod}",
            url="https://avires.dimi.uniud.it/papers/btad/btad.zip",
            license_name="CC BY-SA 4.0 (VT-ADL README; note third-party Anomalib docs cite CC BY-NC-SA 4.0)",
            citation="P. Mishra, R. Verk, D. Fornasier, C. Piciarelli, G.L. Foresti, 'VT-ADL', IEEE ISIE 2021.",
        )
        rep = validate_patchcore_dataset(out_dir)
        if not rep.valid:
            notes.append(f"Validation warnings for {profile_name}: {rep.errors}")
        prepared_dirs.append(str(out_dir))
        profile_stats[profile_name] = {
            "train_good": len(tr_kept),
            "validation_good": len(vg_kept),
            "validation_defect": len(vd_kept),
            "test_good": len(tg_kept),
            "test_defect": len(td_kept),
            "valid": int(rep.valid),
        }

    top_attr = _write_attribution_file(
        pc_root,
        title="BTAD (BeanTech Anomaly Detection)",
        url="https://avires.dimi.uniud.it/papers/btad/btad.zip",
        license_name="CC BY-SA 4.0",
        citation="P. Mishra et al., 'VT-ADL: A Vision Transformer Network for Image Anomaly Detection and Localization', ISIE 2021.",
    )
    all_valid = bool(profile_stats) and all(v.get("valid") == 1 for v in profile_stats.values())
    return PreparationSummary(
        dataset_key="btad",
        product_family="plastic_products",
        prepared_dirs=prepared_dirs,
        total_valid_images=total_valid,
        corrupt_images_skipped=corrupt_total,
        yolo_images_by_split={},
        yolo_boxes_by_split={},
        patchcore_profiles=profile_stats,
        attribution_file=str(top_attr),
        validation_passed=all_valid,
        notes=notes,
    )


def _find_visa_categories_root(visa_root: Path) -> Path:
    root = Path(visa_root).resolve()
    if (root / "pcb1").is_dir():
        return root
    for cand in root.iterdir():
        if cand.is_dir() and (cand / "pcb1").is_dir():
            return cand.resolve()
    return root


def prepare_visa_dataset(
    *,
    visa_root: Path,
    patchcore_out_root: Path,
    yolo_out_dir: Path,
    categories: tuple[str, ...] = ("pcb1", "pcb2", "pcb3", "pcb4", "capsules"),
    dataset_version: str = "visa-v1",
) -> PreparationSummary:
    """Prepare isolated VisA PatchCore banks + justified PCB mask-to-bbox YOLO26s splits."""
    root = _find_visa_categories_root(visa_root)
    pc_root = Path(patchcore_out_root).resolve()
    yolo_dir = Path(yolo_out_dir).resolve()
    if yolo_dir.exists():
        shutil.rmtree(yolo_dir)
    for split in ("train", "val", "test"):
        (yolo_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (yolo_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

    prepared_dirs: list[str] = []
    profile_stats: dict[str, dict[str, int]] = {}
    total_valid = 0
    corrupt_total = 0
    notes: list[str] = []

    yolo_seen_sha: dict[str, set[str]] = {}
    yolo_img_counts = {"train": 0, "val": 0, "test": 0}
    yolo_box_counts = {"train": 0, "val": 0, "test": 0}
    mask_audit_rejected = 0
    mask_audit_accepted = 0

    for cat in categories:
        cat_dir = root / cat
        normal_dir = cat_dir / "Data" / "Images" / "Normal"
        anom_dir = cat_dir / "Data" / "Images" / "Anomaly"
        mask_dir = cat_dir / "Data" / "Masks" / "Anomaly"
        if not normal_dir.is_dir():
            notes.append(f"VisA category '{cat}' not found under {root}; skipped.")
            continue

        norm_files = sorted(
            p for p in normal_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        )
        anom_files = sorted(
            p for p in anom_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
        ) if anom_dir.is_dir() else []

        fam = "plastic_products" if cat == "capsules" else "electronic_pcbs"
        profile_name = f"visa_{cat}__top_down"
        out_pc = pc_root / profile_name
        if out_pc.exists():
            shutil.rmtree(out_pc)

        n_tr_idx, n_val_idx, n_te_idx = _deterministic_three_way_indices(len(norm_files))
        a_val_idx, a_te_idx = _deterministic_two_way_indices(len(anom_files))

        seen_sha: dict[str, set[str]] = {}
        tr_k, c1 = _copy_if_valid_dedup(
            [(norm_files[i], out_pc / "train" / "good" / norm_files[i].name) for i in n_tr_idx],
            seen_sha_by_split=seen_sha,
            split_name="train",
        )
        vg_k, c2 = _copy_if_valid_dedup(
            [(norm_files[i], out_pc / "validation" / "good" / norm_files[i].name) for i in n_val_idx],
            seen_sha_by_split=seen_sha,
            split_name="validation",
        )
        tg_k, c3 = _copy_if_valid_dedup(
            [(norm_files[i], out_pc / "test" / "good" / norm_files[i].name) for i in n_te_idx],
            seen_sha_by_split=seen_sha,
            split_name="test",
        )
        vd_k, c4 = _copy_if_valid_dedup(
            [(anom_files[i], out_pc / "validation" / "defect" / anom_files[i].name) for i in a_val_idx],
            seen_sha_by_split=seen_sha,
            split_name="validation",
        )
        td_k, c5 = _copy_if_valid_dedup(
            [(anom_files[i], out_pc / "test" / "defect" / anom_files[i].name) for i in a_te_idx],
            seen_sha_by_split=seen_sha,
            split_name="test",
        )

        for split_label, kept_list in (("validation", vd_k), ("test", td_k)):
            for src_img, _ in kept_list:
                m_path = mask_dir / f"{src_img.stem}.png"
                if m_path.is_file():
                    dst_m = out_pc / "ground_truth" / split_label / "defect" / f"{src_img.stem}.png"
                    dst_m.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(m_path, dst_m)

        corrupt_total += c1 + c2 + c3 + c4 + c5
        cat_valid = len(tr_k) + len(vg_k) + len(tg_k) + len(vd_k) + len(td_k)
        total_valid += cat_valid

        pc_manifest = PatchCoreDatasetManifest(
            dataset_id=f"visa_{cat}",
            dataset_version=f"{dataset_version}-{cat}",
            product_family=fam,
            product_profile=f"visa_{cat}",
            camera_view="top_down",
            normal_only_train=True,
            licenses=[
                DatasetLicenseMetadata(
                    source_name=f"VisA - {cat}",
                    source_url="https://amazon-visual-anomaly.s3.us-west-2.amazonaws.com/VisA_20220922.tar",
                    license_name="CC BY 4.0",
                    commercial_use_allowed=True,
                    attribution_text="Cite Zou et al. ECCV 2022 and credit Amazon Science.",
                )
            ],
            notes="PROXY_ONLY for plastic_products." if cat == "capsules" else f"VisA {cat} PatchCore isolated bank.",
        )
        (out_pc / "dataset_manifest.json").write_text(pc_manifest.model_dump_json(indent=2), encoding="utf-8")
        _write_attribution_file(
            out_pc,
            title=f"VisA (Visual Anomaly) - {cat}",
            url="https://github.com/amazon-science/spot-diff",
            license_name="CC BY 4.0",
            citation="Y. Zou et al., 'SPot-the-Difference Self-Supervised Pre-training for Anomaly Detection and Segmentation', ECCV 2022.",
        )
        pc_rep = validate_patchcore_dataset(out_pc)
        prepared_dirs.append(str(out_pc))
        profile_stats[profile_name] = {
            "train_good": len(tr_k),
            "validation_good": len(vg_k),
            "validation_defect": len(vd_k),
            "test_good": len(tg_k),
            "test_defect": len(td_k),
            "valid": int(pc_rep.valid),
        }

        # Populate YOLO26s derived dataset strictly for electronic_pcbs (pcb1..pcb4) with justified masks!
        if cat.startswith("pcb"):
            a_tr_y, a_va_y, a_te_y = _deterministic_three_way_indices(len(anom_files))
            # Split normal images as background negatives (cap negatives cleanly to ~2x anomalous per split so class balance stays sensible).
            max_neg = max(10, len(anom_files) * 2)
            sel_norm = norm_files[:max_neg]
            n_tr_y, n_va_y, n_te_y = _deterministic_three_way_indices(len(sel_norm))

            split_map_anom = (
                [("train", anom_files[i]) for i in a_tr_y]
                + [("val", anom_files[i]) for i in a_va_y]
                + [("test", anom_files[i]) for i in a_te_y]
            )
            for split_name, img_src in split_map_anom:
                mask_src = mask_dir / f"{img_src.stem}.png"
                if not mask_src.is_file():
                    mask_audit_rejected += 1
                    continue
                mask_arr = cv2.imread(str(mask_src), cv2.IMREAD_GRAYSCALE)
                if mask_arr is None:
                    mask_audit_rejected += 1
                    continue
                conv = mask_to_yolo_bboxes(
                    mask_arr,
                    class_id=0,
                    defect_type="solder_defect",
                    policy=MaskConversionPolicy(
                        min_component_area_px=16,
                        min_box_side_px=4,
                        max_components_per_image=32,
                        min_fill_ratio=0.08,
                    ),
                )
                if not conv.justified or not conv.boxes:
                    mask_audit_rejected += 1
                    continue
                dst_img = yolo_dir / "images" / split_name / f"{cat}_{img_src.name}"
                kept_y, _ = _copy_if_valid_dedup(
                    [(img_src, dst_img)],
                    seen_sha_by_split=yolo_seen_sha,
                    split_name=split_name,
                )
                if not kept_y:
                    continue
                lbl_lines = [
                    f"{b.class_id} {b.x_center:.6f} {b.y_center:.6f} {b.width:.6f} {b.height:.6f}"
                    for b in conv.boxes
                ]
                (yolo_dir / "labels" / split_name / f"{dst_img.stem}.txt").write_text(
                    "\n".join(lbl_lines) + "\n", encoding="utf-8"
                )
                yolo_img_counts[split_name] += 1
                yolo_box_counts[split_name] += len(conv.boxes)
                mask_audit_accepted += 1

            split_map_norm = (
                [("train", sel_norm[i]) for i in n_tr_y]
                + [("val", sel_norm[i]) for i in n_va_y]
                + [("test", sel_norm[i]) for i in n_te_y]
            )
            for split_name, img_src in split_map_norm:
                dst_img = yolo_dir / "images" / split_name / f"{cat}_good_{img_src.name}"
                kept_y, _ = _copy_if_valid_dedup(
                    [(img_src, dst_img)],
                    seen_sha_by_split=yolo_seen_sha,
                    split_name=split_name,
                )
                if kept_y:
                    (yolo_dir / "labels" / split_name / f"{dst_img.stem}.txt").write_text("", encoding="utf-8")
                    yolo_img_counts[split_name] += 1

    # Write data.yaml & manifest only if YOLO images exist.
    yolo_valid = False
    if sum(yolo_img_counts.values()) > 0:
        pruned_counts = prune_cross_split_near_duplicates(yolo_dir, max_hamming=4)
        if any(pruned_counts.values()):
            notes.append(
                "YOLO cross-split near-duplicate pruning (dHash Hamming <= 4): "
                + ", ".join(f"{k}={v}" for k, v in pruned_counts.items())
            )
        yolo_img_counts, yolo_box_counts = _recount_yolo_dir(yolo_dir)
        data_yaml = {
            "path": str(yolo_dir),
            "train": "images/train",
            "val": "images/val",
            "test": "images/test",
            "nc": 1,
            "names": {0: "solder_defect"},
        }
        (yolo_dir / "data.yaml").write_text(yaml.safe_dump(data_yaml), encoding="utf-8")
        y_manifest = YoloDatasetManifest(
            dataset_id="visa_pcb_derived",
            dataset_version=f"{dataset_version}-yolo",
            product_family="electronic_pcbs",
            product_profiles=["visa_pcb1", "visa_pcb2", "visa_pcb3", "visa_pcb4"],
            defect_classes={0: "solder_defect"},
            split_strategy="deterministic_category_partitioned_sha_dhash_dedup",
            licenses=[
                DatasetLicenseMetadata(
                    source_name="VisA PCB1-4 (CC BY 4.0; tight mask-derived boxes)",
                    source_url="https://amazon-visual-anomaly.s3.us-west-2.amazonaws.com/VisA_20220922.tar",
                    license_name="CC BY 4.0",
                    commercial_use_allowed=True,
                    attribution_text="Cite Zou et al. ECCV 2022 (VisA); boxes derived strictly via justified mask_to_yolo_bboxes.",
                )
            ],
            notes=f"Justified masks converted: {mask_audit_accepted}, rejected/empty: {mask_audit_rejected}.",
        )
        (yolo_dir / "dataset_manifest.json").write_text(y_manifest.model_dump_json(indent=2), encoding="utf-8")
        y_rep = validate_yolo_dataset(yolo_dir)
        yolo_valid = y_rep.valid
        if not y_rep.valid:
            notes.append(f"YOLO validation errors: {y_rep.errors}")
        prepared_dirs.append(str(yolo_dir))

    top_attr = _write_attribution_file(
        yolo_dir if yolo_dir.is_dir() else pc_root,
        title="VisA (Visual Anomaly) PCB1-4 + Capsules",
        url="https://amazon-visual-anomaly.s3.us-west-2.amazonaws.com/VisA_20220922.tar",
        license_name="CC BY 4.0",
        citation="Y. Zou et al., 'SPot-the-Difference Self-Supervised Pre-training for Anomaly Detection and Segmentation', ECCV 2022.",
    )
    notes.append(f"VisA PCB mask-to-YOLO conversion: {mask_audit_accepted} accepted, {mask_audit_rejected} rejected.")
    return PreparationSummary(
        dataset_key="visa",
        product_family="electronic_pcbs",
        prepared_dirs=prepared_dirs,
        total_valid_images=total_valid,
        corrupt_images_skipped=corrupt_total,
        yolo_images_by_split=yolo_img_counts,
        yolo_boxes_by_split=yolo_box_counts,
        patchcore_profiles=profile_stats,
        attribution_file=str(top_attr),
        validation_passed=(yolo_valid or sum(yolo_img_counts.values()) == 0)
        and all(v.get("valid") == 1 for v in profile_stats.values()),
        notes=notes,
    )


def _parse_voc_xml_boxes(xml_path: Path) -> list[tuple[str, float, float, float, float]]:
    """Parse Pascal VOC XML object bounding boxes -> (raw_label, x_c, y_c, w, h)."""
    tree = ET.parse(xml_path)
    root = tree.getroot()
    size = root.find("size")
    if size is None:
        return []
    img_w = float(size.findtext("width") or 0)
    img_h = float(size.findtext("height") or 0)
    if img_w <= 0 or img_h <= 0:
        return []
    boxes: list[tuple[str, float, float, float, float]] = []
    for obj in root.findall("object"):
        name = (obj.findtext("name") or "").strip().lower()
        bnd = obj.find("bndbox")
        if not name or bnd is None:
            continue
        x1 = float(bnd.findtext("xmin") or 0)
        y1 = float(bnd.findtext("ymin") or 0)
        x2 = float(bnd.findtext("xmax") or 0)
        y2 = float(bnd.findtext("ymax") or 0)
        bw = max(0.0, x2 - x1)
        bh = max(0.0, y2 - y1)
        if bw <= 0 or bh <= 0:
            continue
        boxes.append((
            name,
            max(0.0, min(1.0, (x1 + bw / 2.0) / img_w)),
            max(0.0, min(1.0, (y1 + bh / 2.0) / img_h)),
            max(1e-6, min(1.0, bw / img_w)),
            max(1e-6, min(1.0, bh / img_h)),
        ))
    return boxes


def prepare_plastic_shampoo_bottle_dataset(
    *,
    source_path: Path,
    yolo_out_dir: Path,
    dataset_version: str = "shampoo-bottle-v1",
) -> PreparationSummary:
    """Prepare Mendeley Plastic Shampoo Bottle (CC BY 4.0) for YOLO26s supporting TXT, VOC XML, or COCO JSON."""
    src = Path(source_path).resolve()
    work_dir = src
    if src.is_file():
        actual_sha = compute_sha256_file(src)
        if actual_sha != SHAMPOO_BOTTLE_EXPECTED_SHA256:
            raise ValueError(
                f"SHA-256 mismatch on '{src}': expected {SHAMPOO_BOTTLE_EXPECTED_SHA256}, got {actual_sha}."
            )
        work_dir = src.parent / "plastic_shampoo_bottle_extracted"
        safe_extract_archive(src, work_dir)

    all_images = sorted(
        p for p in work_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
    )
    if not all_images:
        raise FileNotFoundError(f"No valid images found under extracted archive path {work_dir}")

    # Discover COCO annotations if present, otherwise inspect sibling XML/TXT labels.
    coco_boxes_by_name: dict[str, list[tuple[int, float, float, float, float]]] = {}
    coco_cats: dict[int, str] = {}
    for jpath in work_dir.rglob("*.json"):
        try:
            data = json.loads(jpath.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(data, dict) and "images" in data and "annotations" in data and "categories" in data:
            id_to_img = {img["id"]: img for img in data["images"]}
            for cat in data["categories"]:
                coco_cats[int(cat["id"])] = str(cat["name"]).strip().lower()
            for ann in data["annotations"]:
                im_info = id_to_img.get(ann["image_id"])
                if not im_info:
                    continue
                iw, ih = float(im_info.get("width", 0)), float(im_info.get("height", 0))
                x, y, bw, bh = ann.get("bbox", [0, 0, 0, 0])
                if iw <= 0 or ih <= 0 or bw <= 0 or bh <= 0:
                    continue
                cat_name = coco_cats.get(int(ann["category_id"]), "")
                cid = SHAMPOO_BOTTLE_CLASS_MAP.get(cat_name, (0, cat_name))[0]
                coco_boxes_by_name.setdefault(Path(im_info["file_name"]).name, []).append((
                    cid,
                    (x + bw / 2.0) / iw,
                    (y + bh / 2.0) / ih,
                    bw / iw,
                    bh / ih,
                ))

    txt_index = {p.stem: p for p in work_dir.rglob("*.txt") if p.name.lower() != "classes.txt"}
    xml_index = {p.stem: p for p in work_dir.rglob("*.xml")}

    yolo_dir = Path(yolo_out_dir).resolve()
    if yolo_dir.exists():
        shutil.rmtree(yolo_dir)
    for sp in ("train", "val", "test"):
        (yolo_dir / "images" / sp).mkdir(parents=True, exist_ok=True)
        (yolo_dir / "labels" / sp).mkdir(parents=True, exist_ok=True)

    annotated_pairs: list[tuple[Path, list[str]]] = []
    corrupt = 0
    for img_path in all_images:
        ok, _ = verify_image_file(img_path)
        if not ok:
            corrupt += 1
            continue
        lbl_lines: list[str] = []
        if img_path.name in coco_boxes_by_name:
            for cid, xc, yc, nw, nh in coco_boxes_by_name[img_path.name]:
                lbl_lines.append(f"{cid} {xc:.6f} {yc:.6f} {nw:.6f} {nh:.6f}")
        elif img_path.stem in xml_index:
            for raw_cls, xc, yc, nw, nh in _parse_voc_xml_boxes(xml_index[img_path.stem]):
                cid = SHAMPOO_BOTTLE_CLASS_MAP.get(raw_cls, (0, raw_cls))[0]
                lbl_lines.append(f"{cid} {xc:.6f} {yc:.6f} {nw:.6f} {nh:.6f}")
        elif img_path.stem in txt_index:
            raw_lines = [ln.strip() for ln in txt_index[img_path.stem].read_text(encoding="utf-8").splitlines() if ln.strip()]
            for ln in raw_lines:
                parts = ln.split()
                if len(parts) == 5:
                    lbl_lines.append(ln)
        if lbl_lines:
            annotated_pairs.append((img_path, lbl_lines))

    tr_i, va_i, te_i = _deterministic_three_way_indices(len(annotated_pairs))
    seen_sha: dict[str, set[str]] = {}
    img_counts = {"train": 0, "val": 0, "test": 0}
    box_counts = {"train": 0, "val": 0, "test": 0}

    for sp_name, idxs in (("train", tr_i), ("val", va_i), ("test", te_i)):
        for i in idxs:
            src_img, lines = annotated_pairs[i]
            dst_img = yolo_dir / "images" / sp_name / src_img.name
            kept, _ = _copy_if_valid_dedup([(src_img, dst_img)], seen_sha_by_split=seen_sha, split_name=sp_name)
            if not kept:
                continue
            (yolo_dir / "labels" / sp_name / f"{dst_img.stem}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
            img_counts[sp_name] += 1
            box_counts[sp_name] += len(lines)

    prune_cross_split_near_duplicates(yolo_dir, max_hamming=4)
    img_counts, box_counts = _recount_yolo_dir(yolo_dir)

    names_map = {v[0]: k for k, v in SHAMPOO_BOTTLE_CLASS_MAP.items()}
    (yolo_dir / "data.yaml").write_text(
        yaml.safe_dump({"path": str(yolo_dir), "train": "images/train", "val": "images/val", "test": "images/test", "nc": len(names_map), "names": names_map}),
        encoding="utf-8",
    )
    manifest = YoloDatasetManifest(
        dataset_id="plastic_shampoo_bottle",
        dataset_version=dataset_version,
        product_family="bottles_packaging",
        product_profiles=["shampoo_bottle_surface"],
        defect_classes=names_map,
        split_strategy="deterministic_70_15_15_sha_dhash_dedup",
        licenses=[
            DatasetLicenseMetadata(
                source_name="Plastic Shampoo Bottle Dataset (Mendeley kthmmbsh8t/1)",
                source_url="https://data.mendeley.com/datasets/kthmmbsh8t/1",
                license_name="CC BY 4.0",
                commercial_use_allowed=True,
                attribution_text="Aftab, Fakhra; Kazmi, Majida (2025), Mendeley Data, DOI: 10.17632/kthmmbsh8t.1.",
            )
        ],
    )
    (yolo_dir / "dataset_manifest.json").write_text(manifest.model_dump_json(indent=2), encoding="utf-8")
    attr = _write_attribution_file(
        yolo_dir,
        title="Plastic Shampoo Bottle Dataset for Surface Defects Detection",
        url="https://data.mendeley.com/datasets/kthmmbsh8t/1",
        license_name="CC BY 4.0",
        citation="Aftab, Fakhra; Kazmi, Majida (2025), DOI: 10.17632/kthmmbsh8t.1.",
    )
    rep = validate_yolo_dataset(yolo_dir)
    return PreparationSummary(
        dataset_key="plastic_shampoo_bottle",
        product_family="bottles_packaging",
        prepared_dirs=[str(yolo_dir)],
        total_valid_images=sum(img_counts.values()),
        corrupt_images_skipped=corrupt,
        yolo_images_by_split=img_counts,
        yolo_boxes_by_split=box_counts,
        patchcore_profiles={},
        attribution_file=str(attr),
        validation_passed=rep.valid,
        notes=[] if rep.valid else list(rep.errors),
    )
