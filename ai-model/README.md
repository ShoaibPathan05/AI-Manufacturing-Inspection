# AI / ML & Computer Vision Module (`ai-model/`)

- **Owner**: Developer 1 — Backend Developer 1 (AI/ML & Computer Vision)
- **Status**: `NOT INITIALIZED` (Documentation & directory placeholder only)

## Purpose
Contains all Computer Vision preprocessing, model loading, training/fine-tuning scripts, defect detection/localization/classification inference logic, and model configuration.

## Planned Structure (`PROPOSED`)
- `weights/` — Local model weights (gitignored if large)
- `preprocess.py` — Image decoding, EXIF fix, RGB conversion, resizing
- `detector.py` — Model loader and `predict_defects(image_path, conf_threshold)` interface
- `label_map.py` — Dataset class to canonical defect taxonomy mapping
- `requirements.txt` — Python AI/ML dependencies (once tech stack is confirmed)

## Documentation References
- [../docs/10_AI_ML_MODEL_PLAN.md](../docs/10_AI_ML_MODEL_PLAN.md)
- [../docs/11_DEFECT_CLASSIFICATION.md](../docs/11_DEFECT_CLASSIFICATION.md)
- [../docs/ai-ml/AI_ML_PLAN.md](../docs/ai-ml/AI_ML_PLAN.md)
- [../docs/ai-ml/DATASET_RESEARCH.md](../docs/ai-ml/DATASET_RESEARCH.md)
- [../docs/ai-ml/MODEL_PROGRESS.md](../docs/ai-ml/MODEL_PROGRESS.md)
