# PatchCore Unknown Anomaly Detection — Training & Validation Guide

> **Owner**: Developer 1 — Shoaib Pathan  
> **Code Status**: `IMPLEMENTED` (`patchcore/{memory_bank,evaluator}.py`, `datasets/patchcore_validator.py`)  
> **Real Industrial Bank Status**: `BLOCKED` (Verified cleanly on synthetic multi-split texture fixtures; awaiting real per-product industrial datasets and `anomalib` GPU training for deep WideResNet50 banks)

---

## 1. Strict Product & View Isolation Rules

1. Every product profile and camera view gets its **own isolated dataset and memory bank** (`<product_profile>__<camera_view>`).
2. `train/good/` must contain **defect-free samples only**, spanning real lighting, orientation, normal finish variation, and production batch variation.
3. Defective and ambiguous samples live strictly in `validation/defect/` (for threshold tuning) and `test/defect/` (held out completely untouched until final evaluation).
4. **Never** reuse a memory bank from `bottle-250` on `pcb-900` or flip between `top_down` and `side_angle`. The backend registry rejects mismatched profiles/views with `inference_status="unavailable"` and assigns `MANUAL_REVIEW`.

---

## 2. Two Supported Artifact Modes

| Mode | Format Key | Backbone / Extractor | Runtime Required in Backend | Best Used For |
| :--- | :--- | :--- | :--- | :--- |
| **Anomalib PatchCore** | `anomalib_onnx` | WideResNet50-2 / ResNet18 (`anomalib`) | `onnxruntime 1.22.1` *(installed!)* | GPU/Colab training -> fast local CPU ONNX inference |
| **WideResNet50-2 ONNX Coreset** | `patchcore_npz` + `wideresnet50_2_onnx` | Pretrained `wide_resnet50_2` (`IMAGENET1K_V2` `layer2+layer3` -> ONNX) + k-center greedy coreset | `onnxruntime 1.22.1` + `numpy` + `scikit-learn` *(installed!)* | Pure CPU runtime in `backend/` without PyTorch installed locally (`weights/patchcore/wideresnet50_2_layer23.onnx`) |
| **Multiscale Pixel Stats Coreset** | `patchcore_npz` | `multiscale-patch-statistics-coreset-v1` (k-center greedy coreset + L2 NN) | `numpy` + `scikit-learn` + `cv2` *(installed!)* | Lightweight unit tests & controlled fixture validation |

*(Artifact `framework_version` always states explicitly which extractor built the bank — never mislabeled as Anomalib when Anomalib was not run.)*

---

## 3. Validation Protocol & Calibration

1. Run `calibrate_threshold_from_validation(val_samples)` using **validation split only**.
2. Evaluate untouched `test/` split via `evaluate_patchcore_predictions()`:
   - Image-level `AUROC`, `Precision`, `Recall`, `F1`, `FPR`, `FNR`
   - Pixel-level `AUROC` and connected-component **`PRO` (`AUC @ FPR <= 0.30`)** when ground-truth binary masks exist
   - Mean & p95 latency (`ms`), saved `patchcore_anomaly_map.png` heatmap overlays
