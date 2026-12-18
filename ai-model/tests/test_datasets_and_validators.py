"""Unit tests for YOLO & PatchCore dataset manifests, annotation checks, and split leakage detection."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import yaml
from PIL import Image

from ai_model.datasets import validate_patchcore_dataset, validate_yolo_dataset


def _save_img(path: Path, arr: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr.astype(np.uint8)).save(path, format="PNG")


def _pattern(seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return rng.integers(0, 255, size=(64, 64, 3), dtype=np.uint8)


def test_yolo_dataset_validator_detects_clean_and_leaked_splits(tmp_path: Path) -> None:
    ds = tmp_path / "yolo_metal"
    for split in ("train", "val", "test"):
        (ds / "images" / split).mkdir(parents=True, exist_ok=True)
        (ds / "labels" / split).mkdir(parents=True, exist_ok=True)

    _save_img(ds / "images/train/t1.png", _pattern(1))
    (ds / "labels/train/t1.txt").write_text("0 0.5 0.5 0.2 0.2\n", encoding="utf-8")

    _save_img(ds / "images/val/v1.png", _pattern(2))
    (ds / "labels/val/v1.txt").write_text("1 0.4 0.4 0.2 0.2\n", encoding="utf-8")

    _save_img(ds / "images/test/s1.png", _pattern(3))
    (ds / "labels/test/s1.txt").write_text("0 0.3 0.3 0.1 0.1\n", encoding="utf-8")

    (ds / "data.yaml").write_text(
        yaml.safe_dump({"names": {0: "scratch", 1: "crack"}, "nc": 2}), encoding="utf-8"
    )
    manifest = {
        "dataset_id": "synthetic-pipeline-check",
        "dataset_version": "0.0.1",
        "product_family": "metal_components",
        "product_profiles": ["plate-100"],
        "defect_classes": {0: "scratch", 1: "crack"},
        "split_strategy": "batch_disjoint",
        "licenses": [
            {
                "source_name": "synthetic-test-fixture",
                "source_url": "https://example.invalid/test",
                "license_name": "CC0-1.0",
                "commercial_use_allowed": True,
            }
        ],
    }
    (ds / "dataset_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    clean_rep = validate_yolo_dataset(ds)
    assert clean_rep.valid is True
    assert clean_rep.split_image_counts == {"train": 1, "val": 1, "test": 1}
    assert clean_rep.split_box_counts == {"train": 1, "val": 1, "test": 1}

    # Inject duplicate image from train into test -> must fail with exact leakage error.
    _save_img(ds / "images/test/leak.png", _pattern(1))
    (ds / "labels/test/leak.txt").write_text("0 0.5 0.5 0.2 0.2\n", encoding="utf-8")
    leaked_rep = validate_yolo_dataset(ds)
    assert leaked_rep.valid is False
    assert leaked_rep.duplicate_leakage_pairs


def test_patchcore_dataset_validator_forbids_defects_in_train_good(tmp_path: Path) -> None:
    ds = tmp_path / "pc_plate"
    for sub in ("train/good", "validation/good", "validation/defect", "test/good", "test/defect"):
        (ds / sub).mkdir(parents=True, exist_ok=True)

    _save_img(ds / "train/good/g1.png", _pattern(10))
    _save_img(ds / "validation/good/vg1.png", _pattern(11))
    _save_img(ds / "validation/defect/vd1.png", _pattern(12))
    _save_img(ds / "test/good/tg1.png", _pattern(13))
    _save_img(ds / "test/defect/td1.png", _pattern(14))

    manifest = {
        "dataset_id": "pc-synthetic-check",
        "dataset_version": "0.0.1",
        "product_profile": "plate-100",
        "product_family": "metal_components",
        "camera_view": "top_down",
        "licenses": [
            {
                "source_name": "synthetic-fixture",
                "source_url": "https://example.invalid",
                "license_name": "CC0-1.0",
                "commercial_use_allowed": True,
            }
        ],
    }
    (ds / "dataset_manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    assert validate_patchcore_dataset(ds).valid is True

    # Contamination in train/good fails cleanly.
    _save_img(ds / "train/good/defect_sample.png", _pattern(15))
    bad = validate_patchcore_dataset(ds)
    assert bad.valid is False
    assert any("train/good" in err for err in bad.errors)
