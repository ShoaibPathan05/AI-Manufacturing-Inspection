"""Tests for Phase 1-4 approved public dataset preparation, WideResNet50-2 ONNX runtime, & Colab assets."""

from __future__ import annotations

import hashlib
import io
import json
import tarfile
import zipfile
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pytest
import yaml
from PIL import Image

from ai_model.datasets import (
    prepare_btad_dataset,
    prepare_plastic_shampoo_bottle_dataset,
    prepare_visa_dataset,
    validate_patchcore_dataset,
    validate_yolo_dataset,
)
from ai_model.datasets.prepare_approved import SHAMPOO_BOTTLE_EXPECTED_SHA256
from ai_model.patchcore import (
    PatchCoreMemoryBankRuntime,
    WideResNetOnnxFeatureExtractor,
    build_coreset_memory_bank_from_good_images,
    calibrate_and_evaluate_patchcore_bank,
)
from ai_model.registry import compute_sha256


def _write_png(path: Path, arr: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr.astype(np.uint8)).save(path, format="PNG")


def _textured(seed: int, size: tuple[int, int] = (64, 64), *, defect_box: bool = False) -> np.ndarray:
    rng = np.random.default_rng(seed)
    base = rng.integers(110, 145, size=(size[1], size[0], 3), dtype=np.uint8)
    if defect_box:
        base[18:44, 16:46] = [235, 25, 25]
    return base


def test_prepare_btad_isolates_products_and_forbids_train_leakage(tmp_path: Path) -> None:
    raw = tmp_path / "BTech_Dataset_transformed"
    for prod in ("01", "02"):
        for idx in range(4):
            _write_png(raw / prod / "train" / "ok" / f"{prod}_tr_{idx}.png", _textured(100 + idx + int(prod) * 20))
        for idx in range(2):
            _write_png(raw / prod / "test" / "ok" / f"{prod}_tok_{idx}.png", _textured(200 + idx + int(prod) * 20))
            _write_png(raw / prod / "test" / "ko" / f"{prod}_tko_{idx}.png", _textured(300 + idx + int(prod) * 20, defect_box=True))
            mask = np.zeros((64, 64), dtype=np.uint8)
            mask[18:44, 16:46] = 255
            _write_png(raw / prod / "ground_truth" / "ko" / f"{prod}_tko_{idx}.png", mask)

    pc_root = tmp_path / "patchcore_prepared"
    summary = prepare_btad_dataset(btad_root=raw, patchcore_out_root=pc_root)
    assert summary.validation_passed is True
    assert set(summary.patchcore_profiles.keys()) == {"btad_01__top_down", "btad_02__top_down"}
    assert summary.yolo_images_by_split == {}  # Never invent YOLO classes from anomaly masks
    assert (pc_root / "btad_01__top_down" / "ATTRIBUTION_AND_LICENSE.txt").is_file()
    assert validate_patchcore_dataset(pc_root / "btad_01__top_down").valid is True

    # Calibrate & evaluate on real prepared splits -> approves manifest strictly from test metrics
    manifests_dir = tmp_path / "manifests"
    out_art = tmp_path / "patchcore_artifacts" / "btad_01"
    build_coreset_memory_bank_from_good_images(
        dataset_dir=pc_root / "btad_01__top_down",
        output_dir=out_art,
        model_id="patchcore-btad-01",
        model_version="v1.0.0",
        image_size=(64, 64),
        patch_grid=8,
        coreset_ratio=0.50,
        manifests_dir=manifests_dir,
    )
    approved, metrics = calibrate_and_evaluate_patchcore_bank(
        dataset_dir=pc_root / "btad_01__top_down",
        model_id="patchcore-btad-01",
        model_version="v1.0.0",
        manifests_dir=manifests_dir,
        ai_model_root=tmp_path,
    )
    assert approved.status == "approved"
    assert metrics["image_auroc"] == pytest.approx(1.0)
    assert metrics["pixel_auroc"] is not None


def test_prepare_visa_and_shampoo_bottle_checksum_and_leakage_guards(tmp_path: Path) -> None:
    visa_raw = tmp_path / "VisA"
    for cat in ("pcb1", "capsules"):
        for idx in range(5):
            _write_png(visa_raw / cat / "Data/Images/Normal" / f"n_{idx}.png", _textured(500 + idx + len(cat) * 10))
        for idx in range(4):
            _write_png(visa_raw / cat / "Data/Images/Anomaly" / f"a_{idx}.png", _textured(600 + idx + len(cat) * 10, defect_box=True))
            mask = np.zeros((64, 64), dtype=np.uint8)
            mask[18:44, 16:46] = 255
            _write_png(visa_raw / cat / "Data/Masks/Anomaly" / f"a_{idx}.png", mask)

    pc_root = tmp_path / "visa_pc"
    yolo_dir = tmp_path / "visa_yolo"
    v_sum = prepare_visa_dataset(
        visa_root=visa_raw,
        patchcore_out_root=pc_root,
        yolo_out_dir=yolo_dir,
        categories=("pcb1", "capsules"),
    )
    assert v_sum.validation_passed is True
    assert set(v_sum.patchcore_profiles.keys()) == {"visa_pcb1__top_down", "visa_capsules__top_down"}
    assert sum(v_sum.yolo_images_by_split.values()) == 9  # 4 anomalous + 5 normal PCB1 samples
    assert sum(v_sum.yolo_boxes_by_split.values()) == 4
    assert validate_yolo_dataset(yolo_dir).valid is True

    # Plastic Shampoo Bottle: verify checksum enforcement + Pascal VOC XML / YOLO TXT parsing
    bad_rar = tmp_path / "bad.rar"
    bad_rar.write_bytes(b"corrupt")
    with pytest.raises(ValueError, match="SHA-256 mismatch"):
        prepare_plastic_shampoo_bottle_dataset(source_path=bad_rar, yolo_out_dir=tmp_path / "out_bad")

    shampoo_dir = tmp_path / "shampoo_extracted"
    for i in range(4):
        _write_png(shampoo_dir / "images" / f"b_{i}.png", _textured(800 + i, defect_box=True))
        (shampoo_dir / "labels" / f"b_{i}.txt").parent.mkdir(parents=True, exist_ok=True)
        (shampoo_dir / "labels" / f"b_{i}.txt").write_text("3 0.5 0.5 0.4 0.3\n", encoding="utf-8")

    s_sum = prepare_plastic_shampoo_bottle_dataset(
        source_path=shampoo_dir,
        yolo_out_dir=tmp_path / "shampoo_yolo",
    )
    assert s_sum.validation_passed is True
    assert s_sum.total_valid_images == 4
    assert sum(s_sum.yolo_boxes_by_split.values()) == 4
    assert len(SHAMPOO_BOTTLE_EXPECTED_SHA256) == 64


def test_wideresnet_onnx_runtime_checksum_and_colab_assets(tmp_path: Path) -> None:
    fake_onnx = tmp_path / "weights" / "patchcore" / "wideresnet50_2_layer23.onnx"
    fake_onnx.parent.mkdir(parents=True, exist_ok=True)
    fake_onnx.write_bytes(b"onnx-placeholder-test-bytes")
    sha = compute_sha256(fake_onnx)

    with pytest.raises(ValueError, match="checksum mismatch"):
        WideResNetOnnxFeatureExtractor(fake_onnx, expected_sha256="0" * 64)

    class _MockOrtSession:
        def get_inputs(self):
            class _Inp:
                name = "images"
            return [_Inp()]

        def run(self, _out_names, feed):
            arr = feed["images"]
            assert arr.shape == (1, 3, 224, 224)
            # Emit deterministic [1, 49, 16] spatial embeddings matching 7x7 grid
            rng = np.random.default_rng(7)
            return [rng.normal(size=(1, 49, 16)).astype(np.float32)]

    with patch("onnxruntime.InferenceSession", return_value=_MockOrtSession()):
        ext = WideResNetOnnxFeatureExtractor(fake_onnx, expected_sha256=sha)
        feats = ext.extract(_textured(9))
        assert feats.shape == (49, 16)
        assert np.allclose(np.linalg.norm(feats, axis=1), 1.0, atol=1e-4)

        # Save NPZ bank referencing relative ONNX backbone & verify PatchCoreMemoryBankRuntime loads it
        bank_path = tmp_path / "patchcore_artifacts" / "demo" / "memory_bank.npz"
        bank_path.parent.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(
            bank_path,
            memory_bank=feats[:16],
            feature_mean=np.zeros((16,), dtype=np.float32),
            feature_std=np.ones((16,), dtype=np.float32),
            score_scale=np.array(0.5, dtype=np.float32),
            image_width=np.array(224, dtype=np.int32),
            image_height=np.array(224, dtype=np.int32),
            patch_grid=np.array(7, dtype=np.int32),
            feature_backend=np.array("wideresnet50_2_onnx"),
            apply_zscore=np.array(0, dtype=np.int32),
            backbone_onnx_path=np.array("weights/patchcore/wideresnet50_2_layer23.onnx"),
            backbone_onnx_sha256=np.array(sha),
        )
        rt = PatchCoreMemoryBankRuntime(bank_path, ai_model_root=tmp_path)
        pred = rt.predict(_textured(9))
        assert 0.0 <= pred.anomaly_score <= 1.0
        assert pred.heatmap_png_bytes[:4] == b"\x89PNG"

    # Verify Colab notebook & YAML config validity
    ai_root = Path(__file__).resolve().parents[1]
    nb_path = ai_root / "notebooks" / "YOLO26s_and_PatchCore_Colab_GPU.ipynb"
    nb = json.loads(nb_path.read_text(encoding="utf-8"))
    assert nb["nbformat"] == 4
    joined = "\n".join("".join(c["source"]) for c in nb["cells"])
    assert "yolo26s.pt" in joined and "colab_train_pipeline.py" in joined

    y_cfg = yaml.safe_load((ai_root / "configs" / "yolo26s_train.yaml").read_text(encoding="utf-8"))
    assert y_cfg["model"]["base_weights"] == "yolo26s.pt"
    assert y_cfg["training"]["imgsz"] == 640
