# YOLO26s Known Defect Detection — Training & Validation Guide

> **Owner**: Developer 1 — Shoaib Pathan  
> **Code Status**: `IMPLEMENTED` (`yolo/{hardware,onnx_runner,trainer,evaluator}.py`, `configs/yolo26s_train.yaml`, `scripts/colab_train_pipeline.py`, `notebooks/YOLO26s_and_PatchCore_Colab_GPU.ipynb`)  
> **Pretrained Checkpoint Status**: `VERIFIED_ON_DISK` (`ai-model/weights/pretrained/yolo26s.pt`, `20,422,725` bytes, SHA-256 `646f8bc3fe0a656803d95c294f7852321748cb29d13466a1af8862e2db384a1b`; license: `AGPL-3.0` open source / Ultralytics Enterprise for closed commercial use)  
> **Fine-Tuned Manufacturing Checkpoint Status**: `COLAB_READY / AWAITING_DATASET_FINISH` (Local laptop has CPU only + `3.25 GB` free RAM and PyTorch R2 wheel download timed out; fine-tuning executes via free Google Colab T4 GPU notebook)

---

## 1. Hardware Audit Findings

Observed via `inspect_training_environment()`:
- **Python**: `3.11.9` (`AMD64`, Windows 11)
- **CPU**: `12` logical cores | **GPU/CUDA**: None (`nvidia-smi` absent)
- **RAM**: `15.64 GB` total (`~2.55 GB` available at inspection time) | **Disk Free**: `245.89 GB`
- **Local Runtime Packages**: `onnxruntime==1.22.1`, `opencv-python==4.12.0.88`, `numpy==2.2.6`, `scipy==1.17.1`, `scikit-learn==1.9.0`.
- **Missing Training Packages**: `torch`, `torchvision`, `ultralytics`, `onnx`.

Because installing full PyTorch + Ultralytics + Anomalib directly into the backend environment risks conflicting with backend pins (`numpy==2.2.6`) and CPU-only training with `<4 GB` free RAM risks OOM, we split cleanly:
- **Training**: Run on Google Colab / Kaggle T4 GPU (or an isolated `ai-model/.venv`) using `ai-model/requirements-train.txt`, export to **`.onnx`** (+ preserve `best.pt`).
- **Local Backend Inference**: Executes exported `.onnx` graphs directly via already-installed **`onnxruntime 1.22.1`**!

---

## 2. Reproducible Training Workflow

```powershell
# 1. Validate dataset (license, labels, class balance, zero leakage)
python -m ai_model.scripts.cloud_gpu_train validate-yolo --dataset-dir ai-model/datasets/yolo/metal_v1

# 2. Train baseline yolo26s -> exports best.pt, last.pt, best.onnx ([1, 300, 6]), training_config.yaml, draft manifest
python -m ai_model.scripts.cloud_gpu_train yolo `
  --dataset-dir ai-model/datasets/yolo/metal_v1 `
  --output-dir ai-model/weights/metal_components/v0.1.0 `
  --model-id yolo-metal-components `
  --model-version v0.1.0 `
  --epochs 50
```

Never approve a model from training loss alone. Compute `evaluate_yolo_predictions()` on the untouched `test/` split (`Precision`, `Recall`, `F1`, `mAP@50`, `mAP@50-95`, per-class AP50, per-family breakdown, FP/FN, latency) and populate `validation_metrics` before calling `approve_manifest()`.
