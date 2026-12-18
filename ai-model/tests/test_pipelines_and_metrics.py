"""Category A synthetic pipeline tests for YOLO metrics, PatchCore memory banks, calibration, and feedback."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from ai_model.calibration import (
    compute_mm_per_px_from_reference_span,
    estimate_linear_and_area_mm,
)
from ai_model.feedback import ReviewedSampleRecord, curate_feedback_snapshot
from ai_model.patchcore import (
    PatchCoreEvalSample,
    PatchCoreMemoryBankRuntime,
    build_coreset_memory_bank_from_good_images,
    calibrate_threshold_from_validation,
    evaluate_patchcore_predictions,
)
from ai_model.yolo import (
    GroundTruthBox,
    ImageEvalSample,
    OnnxYoloDetector,
    YoloBoxDetection,
    evaluate_yolo_predictions,
    inspect_training_environment,
    letterbox_rgb,
    render_yolo_annotated_jpeg,
)


def test_onnx_yolo_decoder_and_letterbox_math() -> None:
    rgb = np.full((320, 640, 3), 120, dtype=np.uint8)
    padded, ratio, (pad_w, pad_h) = letterbox_rgb(rgb, (640, 640))
    assert padded.shape == (640, 640, 3)
    assert ratio == pytest.approx(1.0)
    assert pad_w == 0 and pad_h == 160

    fake_det = OnnxYoloDetector.__new__(OnnxYoloDetector)
    fake_det._class_mapping = {0: "scratch"}
    fake_det._input_size = (640, 640)
    fake_det._iou_threshold = 0.50

    # Ultralytics raw head format [1, 4+1, 2] -> box centered at (320, 320) with w=160, h=80 in padded 640x640
    # Wait: in original 640x320 (pad_h=160): padded y=320 maps to orig_y=160 (0.5), h=80 maps to 0.25!
    raw = np.zeros((1, 5, 2), dtype=np.float32)
    raw[0, :, 0] = [320.0, 320.0, 160.0, 80.0, 0.91]
    raw[0, :, 1] = [100.0, 100.0, 20.0, 20.0, 0.05]  # below threshold
    dets = fake_det._decode_predictions(
        raw=raw,
        orig_w=640,
        orig_h=320,
        ratio=ratio,
        pad_w=pad_w,
        pad_h=pad_h,
        confidence_threshold=0.25,
    )
    assert len(dets) == 1
    assert dets[0].defect_type == "scratch"
    assert dets[0].confidence == pytest.approx(0.91, abs=1e-4)
    assert dets[0].x == pytest.approx(0.375, abs=1e-3)
    assert dets[0].y == pytest.approx(0.375, abs=1e-3)
    assert dets[0].width == pytest.approx(0.25, abs=1e-3)
    assert dets[0].height == pytest.approx(0.25, abs=1e-3)


def test_hardware_preflight_and_yolo_metrics_pipeline() -> None:
    hw = inspect_training_environment()
    assert hw.cpu_cores >= 1
    assert hw.ram_total_gb > 0

    rgb = np.full((128, 128, 3), 210, dtype=np.uint8)
    pred = YoloBoxDetection(
        class_id=0, defect_type="scratch", confidence=0.9, x=0.1, y=0.1, width=0.2, height=0.2
    )
    annotated = render_yolo_annotated_jpeg(rgb, [pred])
    assert annotated[:2] == b"\xff\xd8"

    samples = [
        ImageEvalSample(
            image_id="img1",
            product_family="metal_components",
            ground_truth=[GroundTruthBox(0, "scratch", 0.1, 0.1, 0.2, 0.2)],
            predictions=[pred],
            latency_ms=14.0,
        ),
        ImageEvalSample(
            image_id="img2",
            product_family="metal_components",
            ground_truth=[GroundTruthBox(1, "crack", 0.5, 0.5, 0.2, 0.2)],
            predictions=[],
            latency_ms=16.0,
        ),
    ]
    report = evaluate_yolo_predictions(samples)
    assert report.total_true_positives == 1
    assert report.total_false_negatives == 1
    assert report.total_false_positives == 0
    assert report.per_class["scratch"].ap50 == pytest.approx(1.0)
    assert report.per_class["crack"].recall == pytest.approx(0.0)
    assert report.latency_mean_ms == pytest.approx(15.0)


def test_patchcore_coreset_training_calibration_and_pro_evaluation(tmp_path: Path) -> None:
    ds = tmp_path / "pc_ds"
    for sub in ("train/good", "validation/good", "validation/defect", "test/good", "test/defect"):
        (ds / sub).mkdir(parents=True, exist_ok=True)

    rng = np.random.default_rng(7)
    xs = np.linspace(0, 1, 128, dtype=np.float32)
    ys = np.linspace(0, 1, 128, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)

    def _textured_plate(offset: float, flip: bool = False) -> np.ndarray:
        pat = (160 + 25 * np.sin(3.5 * gx + offset) + 15 * np.cos(2.5 * gy - offset)).astype(np.float32)
        if flip:
            pat = pat.T
        rgb = np.stack([pat, pat * 0.98, pat * 0.95], axis=-1)
        return np.clip(rgb, 0, 255).astype(np.uint8)

    for i in range(6):
        normal = _textured_plate(0.4 * i, flip=(i % 2 == 1))
        noise = rng.integers(-2, 3, size=normal.shape)
        normal = np.clip(normal.astype(np.int16) + noise, 0, 255).astype(np.uint8)
        Image.fromarray(normal).save(ds / f"train/good/n_{i}.png")

    val_good_img = _textured_plate(1.2, flip=False)
    val_bad_img = val_good_img.copy()
    val_bad_img[40:72, 40:72] = [20, 20, 240]

    test_good_img = _textured_plate(2.7, flip=True)
    test_bad_img = test_good_img.copy()
    test_bad_img[40:72, 40:72] = [25, 25, 235]

    gt_mask = np.zeros((128, 128), dtype=np.uint8)
    gt_mask[40:72, 40:72] = 1

    Image.fromarray(val_good_img).save(ds / "validation/good/vg1.png")
    Image.fromarray(val_bad_img).save(ds / "validation/defect/vd1.png")
    Image.fromarray(test_good_img).save(ds / "test/good/tg1.png")
    Image.fromarray(test_bad_img).save(ds / "test/defect/td1.png")

    manifest_json = {
        "dataset_id": "synthetic-coreset-pipeline",
        "dataset_version": "0.1.0",
        "product_profile": "bottle-250ml",
        "product_family": "bottles_packaging",
        "camera_view": "top_down",
        "licenses": [
            {
                "source_name": "synthetic-unit-fixture",
                "source_url": "https://example.invalid",
                "license_name": "CC0-1.0",
                "commercial_use_allowed": True,
            }
        ],
    }
    (ds / "dataset_manifest.json").write_text(json.dumps(manifest_json), encoding="utf-8")

    manifests_dir = tmp_path / "manifests"
    out_dir = tmp_path / "pc_artifacts" / "bottle-250ml"
    created_manifest = build_coreset_memory_bank_from_good_images(
        dataset_dir=ds,
        output_dir=out_dir,
        model_id="pc-bottle-250ml",
        model_version="v0.1.0",
        image_size=(128, 128),
        patch_grid=8,
        manifests_dir=manifests_dir,
    )
    assert created_manifest.status == "draft"
    assert created_manifest.artifact_format == "patchcore_npz"

    runtime = PatchCoreMemoryBankRuntime(out_dir / "memory_bank.npz")
    val_good_pred = runtime.predict(val_good_img, anomaly_threshold=0.5)
    val_bad_pred = runtime.predict(val_bad_img, anomaly_threshold=0.5)
    assert val_bad_pred.anomaly_score > val_good_pred.anomaly_score
    assert val_bad_pred.heatmap_png_bytes[:8] == b"\x89PNG\r\n\x1a\n"

    calib = calibrate_threshold_from_validation(
        [
            PatchCoreEvalSample("vg1", False, val_good_pred.anomaly_score),
            PatchCoreEvalSample("vd1", True, val_bad_pred.anomaly_score),
        ]
    )
    assert calib.validation_f1 == pytest.approx(1.0)

    test_good_pred = runtime.predict(test_good_img, anomaly_threshold=calib.calibrated_threshold)
    test_bad_pred = runtime.predict(test_bad_img, anomaly_threshold=calib.calibrated_threshold)
    test_rep = evaluate_patchcore_predictions(
        [
            PatchCoreEvalSample(
                "tg1", False, test_good_pred.anomaly_score, test_good_pred.anomaly_map, np.zeros((128, 128)), 5.0
            ),
            PatchCoreEvalSample(
                "td1", True, test_bad_pred.anomaly_score, test_bad_pred.anomaly_map, gt_mask, 7.0
            ),
        ],
        threshold=calib.calibrated_threshold,
        split_name="test",
    )
    assert test_rep.image_auroc == pytest.approx(1.0)
    assert test_rep.pixel_auroc is not None and test_rep.pixel_auroc > 0.90
    assert test_rep.pro_score is not None and test_rep.pro_score > 0.80


def test_calibration_and_feedback_snapshot_rules(tmp_path: Path) -> None:
    scale = compute_mm_per_px_from_reference_span(pixel_span=200.0, known_physical_mm=10.0)
    assert scale == pytest.approx(0.05)
    assert estimate_linear_and_area_mm(
        pixel_width=20.0, pixel_height=10.0, pixel_area=200.0, mm_per_px=None
    ) == {"width_mm": None, "height_mm": None, "area_mm2": None}
    phys = estimate_linear_and_area_mm(
        pixel_width=20.0, pixel_height=10.0, pixel_area=200.0, mm_per_px=scale
    )
    assert phys["area_mm2"] == pytest.approx(0.5)

    snap = curate_feedback_snapshot(
        [
            ReviewedSampleRecord(
                feedback_item_id="fb1",
                inspection_id="i1",
                product_id="p1",
                product_family="metal_components",
                review_state="corrected",
                action="correct_defect_type",
                original_defect_type="scratch",
                corrected_defect_type="crack",
                image_storage_key="inspection-images/x.png",
                reviewed_at=datetime.now(timezone.utc),
            ),
            ReviewedSampleRecord(
                feedback_item_id="fb2",
                inspection_id="i2",
                product_id="p1",
                review_state="pending",
                action="confirm_defect",
                image_storage_key="inspection-images/y.png",
                reviewed_at=datetime.now(timezone.utc),
            ),
        ],
        dataset_version="v-fb-1",
        output_path=tmp_path / "feedback.json",
    )
    assert snap.sample_count == 1
    assert snap.auto_retrain_triggered is False
    assert snap.class_counts == {"crack": 1}
