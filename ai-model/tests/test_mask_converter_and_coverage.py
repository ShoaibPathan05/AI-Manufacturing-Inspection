"""Tests for justified mask-to-bbox conversion, 6-family public dataset catalog, and YOLO26s ONNX decoding."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from ai_model.datasets import (
    MaskConversionPolicy,
    build_six_family_coverage_report,
    load_public_datasets_catalog,
    mask_to_yolo_bboxes,
)
from ai_model.product_profiles import INITIAL_PRODUCT_FAMILIES
from ai_model.yolo import OnnxYoloDetector, inspect_training_environment, letterbox_rgb


def test_mask_to_yolo_bboxes_enforces_justification_rules() -> None:
    # 1. Clean blank mask -> justified with 0 boxes
    blank = np.zeros((100, 100), dtype=np.uint8)
    clean_res = mask_to_yolo_bboxes(blank, class_id=0, defect_type="scratch")
    assert clean_res.justified is True
    assert clean_res.boxes == []

    # 2. Compact binary defect block (20x30 px at x=30..50, y=40..70)
    tight = np.zeros((100, 100), dtype=np.uint8)
    tight[40:70, 30:50] = 255
    ok_res = mask_to_yolo_bboxes(tight, class_id=2, defect_type="crack")
    assert ok_res.justified is True
    assert len(ok_res.boxes) == 1
    box = ok_res.boxes[0]
    assert box.annotation_provenance == "derived_from_pixel_mask"
    assert box.x_center == pytest.approx(0.40, abs=1e-3)
    assert box.y_center == pytest.approx(0.55, abs=1e-3)
    assert box.width == pytest.approx(0.20, abs=1e-3)
    assert box.height == pytest.approx(0.30, abs=1e-3)

    # 3. Weak elliptical masks (e.g. DAGM) MUST be rejected
    weak_res = mask_to_yolo_bboxes(
        tight,
        class_id=0,
        defect_type="scratch",
        policy=MaskConversionPolicy(is_weak_elliptical_mask=True),
    )
    assert weak_res.justified is False
    assert weak_res.boxes == []

    # 4. Excessively fragmented speckle mask (> max_components_per_image) MUST be rejected
    noisy = np.zeros((100, 100), dtype=np.uint8)
    for r in range(0, 80, 4):
        for c in range(0, 80, 4):
            noisy[r : r + 2, c : c + 2] = 255
    frag_res = mask_to_yolo_bboxes(
        noisy,
        class_id=0,
        defect_type="stain",
        policy=MaskConversionPolicy(max_components_per_image=20),
    )
    assert frag_res.justified is False


def test_public_dataset_catalog_licenses_and_six_family_honesty(tmp_path: Path) -> None:
    catalog, defaults = load_public_datasets_catalog()
    assert {"deeppcb", "visa", "aitex", "gc10_det", "mpdd", "mvtec_ad", "btad", "autovi", "plastic_shampoo_bottle"}.issubset(
        set(catalog.keys())
    )
    # Critical license traps explicitly captured:
    assert catalog["deeppcb"].commercial_use_allowed is False
    assert catalog["aitex"].commercial_use_allowed is False
    assert "NC-ND" in catalog["aitex"].image_license
    assert catalog["mvtec_ad"].commercial_use_allowed is False
    assert "NC-SA" in catalog["mvtec_ad"].image_license
    assert catalog["gc10_det"].commercial_use_allowed is False
    assert catalog["visa"].commercial_use_allowed is True
    assert catalog["plastic_shampoo_bottle"].commercial_use_allowed is True

    # Real repo root -> verified local approved datasets are counted honestly from disk.
    repo_report = {r.product_family: r for r in build_six_family_coverage_report()}
    assert set(repo_report.keys()) == set(INITIAL_PRODUCT_FAMILIES)
    for item in repo_report.values():
        assert item.yolo_target_arch == "yolo26s"
        # No defect-specific YOLO model is trained/approved in this repo snapshot.
        assert item.approved_yolo_models == []
    # Verified local VisA + BTAD preparations exist for electronic_pcbs & plastic_products.
    assert repo_report["electronic_pcbs"].local_image_count > 0
    assert repo_report["electronic_pcbs"].local_defective_image_count > 0
    assert repo_report["plastic_products"].local_image_count > 0
    assert repo_report["plastic_products"].local_defective_image_count > 0
    assert repo_report["electronic_pcbs"].coverage_status == "REAL_DATASET_PRESENT_PENDING_TRAINING"
    assert repo_report["plastic_products"].coverage_status == "PROXY_ONLY"
    # Families without downloaded approved datasets must stay at 0 with baseline status.
    for fam in ("metal_components", "automotive_parts", "textile_fabric", "bottles_packaging"):
        item = repo_report[fam]
        assert item.local_image_count == 0
        assert item.approved_patchcore_models == []
        assert item.coverage_status in {"DATASET_PENDING_APPROVAL", "PROXY_ONLY", "DATASET_BLOCKED"}

    # Verify disk counter stays honest when an isolated temp ai-model tree has images.
    fake_ai = tmp_path / "ai_model"
    (fake_ai / "configs").mkdir(parents=True)
    real_ai = Path(__file__).resolve().parents[1]
    (fake_ai / "configs" / "product_families.yaml").write_text(
        (real_ai / "configs" / "product_families.yaml").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    (fake_ai / "configs" / "public_datasets_registry.yaml").write_text(
        (real_ai / "configs" / "public_datasets_registry.yaml").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    pc_ds = fake_ai / "datasets" / "patchcore" / "pcb_demo"
    (pc_ds / "train" / "good").mkdir(parents=True)
    (pc_ds / "validation" / "defect").mkdir(parents=True)
    Image.new("RGB", (32, 32)).save(pc_ds / "train" / "good" / "ok.png")
    Image.new("RGB", (32, 32)).save(pc_ds / "validation" / "defect" / "bad.png")
    (pc_ds / "dataset_manifest.json").write_text(
        json.dumps({"product_family": "electronic_pcbs"}), encoding="utf-8"
    )
    tmp_report = {r.product_family: r for r in build_six_family_coverage_report(ai_model_root=fake_ai)}
    assert tmp_report["electronic_pcbs"].local_image_count == 2
    assert tmp_report["electronic_pcbs"].local_normal_image_count == 1
    assert tmp_report["electronic_pcbs"].local_defective_image_count == 1
    assert tmp_report["electronic_pcbs"].coverage_status == "REAL_DATASET_PRESENT_PENDING_TRAINING"


def test_yolo26s_end_to_end_nms_free_onnx_decoding_and_preflight() -> None:
    assert inspect_training_environment().recommended_yolo_variant == "yolo26s"

    rgb = np.full((320, 640, 3), 140, dtype=np.uint8)
    _, ratio, (pad_w, pad_h) = letterbox_rgb(rgb, (640, 640))

    det = OnnxYoloDetector.__new__(OnnxYoloDetector)
    det._class_mapping = {0: "scratch", 1: "solder_defect"}
    det._input_size = (640, 640)
    det._iou_threshold = 0.50

    # YOLO26s end-to-end NMS-free shape: (1, 300, 6) = [x1, y1, x2, y2, conf, class_id]
    raw = np.zeros((1, 300, 6), dtype=np.float32)
    # In 640x320 letterboxed to 640x640 (pad_w=0, pad_h=160): y in [240..400] -> orig y in [80..240] (0.25..0.75)
    raw[0, 0] = [160.0, 240.0, 320.0, 400.0, 0.93, 1.0]
    raw[0, 1] = [10.0, 10.0, 30.0, 30.0, 0.12, 0.0]  # below confidence threshold

    preds = det._decode_predictions(
        raw=raw,
        orig_w=640,
        orig_h=320,
        ratio=ratio,
        pad_w=pad_w,
        pad_h=pad_h,
        confidence_threshold=0.25,
    )
    assert len(preds) == 1
    assert preds[0].class_id == 1
    assert preds[0].defect_type == "solder_defect"
    assert preds[0].confidence == pytest.approx(0.93, abs=1e-4)
    assert preds[0].x == pytest.approx(0.25, abs=1e-3)
    assert preds[0].y == pytest.approx(0.25, abs=1e-3)
    assert preds[0].width == pytest.approx(0.25, abs=1e-3)
    assert preds[0].height == pytest.approx(0.50, abs=1e-3)
