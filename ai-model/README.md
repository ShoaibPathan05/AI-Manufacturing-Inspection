# AI / ML & Computer Vision Module (`ai-model/`)

> **Owner**: Developer 1 — Shoaib Pathan (Backend Architecture & AI/ML Integration Owner; two-developer team with Developer 2 — Frontend Developer)  
> **Code & Pipeline Status**: `IMPLEMENTED_AND_CPU_VERIFIED_LOCALLY` (`ai-model/src/ai_model/` package, multi-product taxonomy & manifest registry, Python `3.11.9` test suite **`15 passed in 48.46s`**, CPU ONNX Runtime `1.22.1` runtime verified)  
> **Real Artifacts & Dataset Status**: `PARTIAL_LOCAL_VERIFIED` — official pretrained COCO `yolo26s.pt`/`yolo26s.onnx` load and run on CPU but are **not defect models**; `WideResNet50-2` layer2+3 ONNX extractor verified; **8 approved profile-isolated PatchCore memory banks** (`btad_01`–`03`, `visa_capsules`, `visa_pcb1`–`4`) built, validation-calibrated, and CPU-verified; VisA + BTAD archives verified and split (`7,556` PatchCore images + `926` derived YOLO images); Plastic Shampoo Bottle remains Cloudflare-gated with `0` local images. No defect-specific YOLO checkpoint exists; **no product family is `READY`**. See [../docs/ML_MODEL_DOCUMENTATION.md](../docs/ML_MODEL_DOCUMENTATION.md), [../docs/DATASET_PROVENANCE.md](../docs/DATASET_PROVENANCE.md), and [reports/real_inference_verification.json](reports/real_inference_verification.json).

---

## 1. Directory Structure

```text
ai-model/
├── pyproject.toml                       # ai_model package configuration
├── requirements.txt                     # Lightweight inference pins aligned with backend Python 3.11 (onnxruntime 1.22, cv2, scipy, sklearn)
├── requirements-train.txt               # GPU / Colab training dependencies (PyTorch, Ultralytics, Anomalib, ONNX)
├── configs/
│   ├── product_families.yaml            # 6 initial manufacturing families + extensible aliases & rules
│   ├── public_datasets_registry.yaml    # License-verified public industrial dataset catalog (3 approved)
│   └── yolo26s_train.yaml               # Reproducible YOLO26s fine-tuning & ONNX [1, 300, 6] export config
├── notebooks/
│   └── YOLO26s_and_PatchCore_Colab_GPU.ipynb # Free Google Colab T4 GPU pipeline (Phases 1-4 -> bundle zip)
├── src/ai_model/
│   ├── product_profiles.py              # Product family, profile, camera view & calibration resolver
│   ├── taxonomy.py                      # 13+ canonical defect classes & dataset-specific label mappings
│   ├── registry.py                      # Strict versioned manifest registry, SHA-256 verification & rollback
│   ├── calibration.py                   # Explicit mm_per_px calibration prerequisites (no invented mm^2)
│   ├── feedback.py                      # Versioned human-review feedback snapshot curator (no auto-retrain)
│   ├── datasets/
│   │   ├── mask_converter.py            # Justified pixel-mask to YOLO26s bbox converter (rejects weak/speckle masks)
│   │   ├── patchcore_validator.py       # Strict train/good purity & product/view dataset validation
│   │   ├── prepare_approved.py          # VisA, BTAD & Plastic Shampoo Bottle verification & leakage-free splitting
│   │   ├── public_catalog.py            # License-compliant 6-family public dataset coverage inspector
│   │   └── yolo_validator.py            # License check, box bounds, corrupt check, SHA-256 & dHash leakage checks
│   ├── yolo/
│   │   ├── hardware.py                  # Real CPU/RAM/Disk/CUDA/package preflight check (target: yolo26s)
│   │   ├── onnx_runner.py               # ONNX Runtime YOLO26s ([1, 300, 6] NMS-free) & YOLOv8 decoder + overlay renderer
│   │   ├── trainer.py                   # Reproducible Ultralytics YOLO26s trainer, ONNX test evaluator & Cloud GPU instructions
│   │   └── evaluator.py                 # Precision, Recall, F1, mAP@50, mAP@50-95, FP/FN, per-family & latency
│   └── patchcore/
│       ├── backbone_onnx.py             # WideResNet50-2 (IMAGENET1K_V2 layer2+layer3) ONNX exporter & CPU extractor
│       ├── memory_bank.py               # Anomalib trainer, ONNX & NPZ coreset bank, validation calibration & test eval
│       └── evaluator.py                 # Validation-only threshold calibration, Image/Pixel AUROC, PRO@0.30, FPR/FNR
├── scripts/
│   ├── cloud_gpu_train.py               # CLI entrypoint for preflight, dataset validation, YOLO & PatchCore runs
│   ├── colab_train_pipeline.py          # Complete Colab GPU trainer/evaluator & trained bundle packager
│   ├── download_approved_datasets.py    # Resumable curl -C - downloader (VisA/BTAD) & Mendeley SHA-256 check
│   ├── prepare_approved_datasets.py     # CLI preparing approved raw archives into clean splits & inventory manifests
│   ├── build_approved_patchcore_banks.py # Builds/calibrates/approves 8 PatchCore banks from verified train/good images
│   ├── verify_real_inference.py         # Real-data CPU inference smoke run -> reports/real_inference_verification.json
│   └── setup? (none)                    # Supabase setup lives under backend/scripts/
├── manifests/
│   ├── dataset_inventory.json           # Merged VisA/BTAD + blocked shampoo inventory
│   ├── dataset_inventory_visa.json      # VisA split preparation/validation evidence
│   ├── dataset_inventory_btad.json      # BTAD split preparation/validation evidence
│   ├── patchcore-*-v1.0.0.json          # 8 approved PatchCore manifests (thresholds + held-out test metrics + checksums)
│   └── model_manifest.template.json     # Schema template (_template_only: true — never active)
├── reports/
│   └── real_inference_verification.json # Real CPU single-sample inference smoke evidence
├── datasets/
│   ├── yolo/                            # Prepared YOLO splits (gitignored)
│   └── patchcore/                       # Prepared product/view PatchCore splits (gitignored)
├── weights/pretrained/                  # Pretrained yolo26s.pt / yolo26s.onnx (gitignored)
├── patchcore_artifacts/                 # backbones/wideresnet50_2_layer23.onnx (+ .data) and 8 profile memory_bank.npz (gitignored)
├── tests/                               # Category A unit & pipeline verification tests
└── docs/                                # Detailed AI/ML engineering manuals
```

---

## 2. Supported Product Families (`configs/product_families.yaml`)

1. `metal_components` — Metal Components & Sheets
2. `automotive_parts` — Automotive Parts
3. `plastic_products` — Plastic Products
4. `electronic_pcbs` — Electronic Components & PCBs
5. `textile_fabric` — Textile & Fabric
6. `bottles_packaging` — Bottles & Packaging

Additional product families can be added cleanly via `configs/product_families.yaml` and product `inspection_criteria.product_family`.

---

## 3. Running Preflight & Pipeline Tests

```powershell
# Preflight check (CPU/RAM/CUDA/packages)
$env:PYTHONPATH = "src"
python -m ai_model.scripts.cloud_gpu_train preflight

# Run Category A unit & synthetic pipeline tests
python -m pytest -v -rs -p no:cacheprovider tests
```

Latest observed result: **`15 passed in 48.46s`** (run from repository root with `PYTHONPATH=ai-model/src` and `ai-model/.venv/Scripts/python.exe`).

---

## 4. Verified Local CPU Runtime & Approved Banks (2026-12-19)

- **Pretrained detector**: `weights/pretrained/yolo26s.pt` (`20,422,725` bytes, SHA-256 `646f8bc3fe0a656803d95c294f7852321748cb29d13466a1af8862e2db384a1b`) and `weights/pretrained/yolo26s.onnx` (`38,233,251` bytes, SHA-256 `2143e3c6f9fabe263ab80d165d9eafcd77393f1650769213561b96f4cc3ea92e`). Both loaded and ran on real VisA sample `0854.JPG` on CPU with `0` detections at confidence `0.25` (`both_empty=true`). This is a COCO-80 general object detector and is **not** a manufacturing defect model.
- **Feature extractor**: `patchcore_artifacts/backbones/wideresnet50_2_layer23.onnx` (`225,464` bytes, SHA-256 `be55b5020b5d382dfed17b4804e0dfa1b25e273f84293dabee1a2c5f1ab2c6dc`, plus `.onnx.data` `99,371,008` bytes). Real CPU run returned `[784, 384]` float32 features with L2 norm `1.0`.
- **Approved PatchCore banks**: All 8 manifests have `status: "approved"`, checksums match on disk, and each ran on real good + defect samples with valid PNG heatmaps. Held-out test metrics and per-sample smoke observations are kept separate in [../docs/ML_MODEL_DOCUMENTATION.md](../docs/ML_MODEL_DOCUMENTATION.md). Several banks have weak test recall/FPR; no product family is `READY` (`electronic_pcbs=LIMITED`, `plastic_products=PROXY_ONLY`, remaining 4 `INSUFFICIENT_REFERENCE_DATA`).
- **Datasets**: VisA + BTAD archives verified locally; `13,361` raw images downloaded, `7,556` prepared PatchCore images, `926` derived VisA YOLO images. Plastic Shampoo Bottle is blocked by the Cloudflare gate and has `0` images; no synthetic substitute used. See [../docs/DATASET_PROVENANCE.md](../docs/DATASET_PROVENANCE.md).
- **Evidence boundary**: Real CPU single-sample verification lives in [reports/real_inference_verification.json](reports/real_inference_verification.json). No defect-specific YOLO fine-tuning was run. Do not present COCO detections, synthetic fixtures, or proxy scores as production defect accuracy.

---

## 5. Detailed AI/ML Documentation

- [AI_MODEL_IMPLEMENTATION_ROADMAP.md](docs/AI_MODEL_IMPLEMENTATION_ROADMAP.md)
- [DATASET_COLLECTION_AND_ANNOTATION_PLAN.md](docs/DATASET_COLLECTION_AND_ANNOTATION_PLAN.md)
- [YOLO_TRAINING_AND_VALIDATION.md](docs/YOLO_TRAINING_AND_VALIDATION.md)
- [PATCHCORE_TRAINING_AND_VALIDATION.md](docs/PATCHCORE_TRAINING_AND_VALIDATION.md)
- [MULTI_PRODUCT_MODEL_REGISTRY.md](docs/MULTI_PRODUCT_MODEL_REGISTRY.md)
- [MODEL_EVALUATION_REPORT.md](docs/MODEL_EVALUATION_REPORT.md)
- [MODEL_ARTIFACT_MANAGEMENT.md](docs/MODEL_ARTIFACT_MANAGEMENT.md)
