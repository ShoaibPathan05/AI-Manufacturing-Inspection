# AI / ML & Computer Vision Module (`ai-model/`)

> **Owner**: Developer 1 — Shoaib Pathan (Backend Architecture & AI/ML Integration Owner; two-developer team with Developer 2 — Frontend Developer)  
> **Code & Pipeline Status**: `IMPLEMENTED & PIPELINE-TESTED` (`ai-model/src/ai_model/` package, multi-product taxonomy & manifest registry, dataset/leakage/preparation pipelines for approved `VisA`/`BTAD`/`Plastic Shampoo Bottle`, ONNX/Ultralytics `YOLO26s` runner/trainer/evaluator, `WideResNet50-2` layer2+layer3 ONNX PatchCore extractor + coreset/Anomalib pipelines, Google Colab Free T4 GPU notebook & CLI)  
> **Real-Model Weight & Dataset Status**: `IN_PROGRESS / COLAB_HANDOFF_READY` (`yolo26s.pt` official baseline downloaded & SHA-256 verified at `ai-model/weights/pretrained/yolo26s.pt`; `btad.zip` `180 MB` & `VisA_20220922.tar` `152 MB` partial resumable archives on disk; `Plastic Shampoo Bottle` awaits manual browser download due to Mendeley Cloudflare gate; GPU training runs via free Colab T4 notebook)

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
│   └── prepare_approved_datasets.py     # CLI preparing approved raw archives into clean splits & dataset_inventory.json
├── manifests/
│   └── model_manifest.template.json     # Schema template (_template_only: true — never active)
├── datasets/
│   ├── yolo/                            # Organized YOLO datasets (train/val/test images + labels + data.yaml + dataset_manifest.json)
│   └── patchcore/                       # Organized product/view PatchCore folders (train/good, validation/*, test/*)
├── weights/                             # Versioned YOLO .onnx / .pt artifacts (gitignored)
├── patchcore_artifacts/                 # Versioned product/view PatchCore exports (gitignored)
├── tests/                               # Category A unit & synthetic pipeline verification tests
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

---

## 4. Detailed AI/ML Documentation

- [AI_MODEL_IMPLEMENTATION_ROADMAP.md](docs/AI_MODEL_IMPLEMENTATION_ROADMAP.md)
- [DATASET_COLLECTION_AND_ANNOTATION_PLAN.md](docs/DATASET_COLLECTION_AND_ANNOTATION_PLAN.md)
- [YOLO_TRAINING_AND_VALIDATION.md](docs/YOLO_TRAINING_AND_VALIDATION.md)
- [PATCHCORE_TRAINING_AND_VALIDATION.md](docs/PATCHCORE_TRAINING_AND_VALIDATION.md)
- [MULTI_PRODUCT_MODEL_REGISTRY.md](docs/MULTI_PRODUCT_MODEL_REGISTRY.md)
- [MODEL_EVALUATION_REPORT.md](docs/MODEL_EVALUATION_REPORT.md)
- [MODEL_ARTIFACT_MANAGEMENT.md](docs/MODEL_ARTIFACT_MANAGEMENT.md)
