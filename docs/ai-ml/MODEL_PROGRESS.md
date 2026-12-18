# Model Development Progress

- **Owner**: Developer 1 — Shoaib Pathan (AI/ML Integration Lead; *no separate third AI/ML developer — real dataset download & model validation pending*)
- **Progress Status**: `PIPELINE_IMPLEMENTED — COLAB_TRAINING_READY` (`ai-model/src/ai_model/` + `yolo26s.pt` verified (`20.4 MB`, SHA-256 matched) + `WideResNet50-2` ONNX PatchCore extractor + `YOLO26s_and_PatchCore_Colab_GPU.ipynb` + **`15/15`** unit tests verified; zero fake manufacturing metrics claimed)

---

## 1. Objectives

Track actual, verified milestones across dataset preparation, preprocessing, model selection/training, inference optimization, and evaluation.

---

## 2. Tasks & Milestone Checklist

| Milestone | Status | Date/Time | Notes |
| :--- | :--- | :--- | :--- |
| Dataset finalized & verified | `IN_PROGRESS` | 2026-12-18 | User approved `VisA`, `BTAD`, `Plastic Shampoo Bottle`; prep/split pipeline built & unit-tested (`prepare_approved.py`); `btad.zip` `180 MB` & `VisA_20220922.tar` `152 MB` resume-ready locally; Mendeley bottle `.rar` Cloudflare-gated |
| Preprocessing & multi-product registry implemented | `TESTED_WITH_MOCKS` | 2026-12-18 | `ai-model/src/ai_model/{product_profiles,taxonomy,registry,calibration,feedback}.py` + `ai-model/tests/` (`15/15` passed) |
| Baseline ONNX / PatchCore coreset pipeline smoke-tested | `TESTED_WITH_MOCKS` | 2026-12-18 | Official `yolo26s.pt` downloaded (`20,422,725` bytes, SHA-256 `646f8bc...`); `WideResNet50-2` ONNX extractor (`backbone_onnx.py`), validation-calibration -> test eval (`calibrate_and_evaluate_patchcore_bank`) & `YOLO26s` ONNX `[1, 300, 6]` verified (`15/15` `ai-model` + backend `YOLO26s` manifest test); NO real fine-tuned accuracy claimed |
| Real YOLO / Anomalib training completed | `BLOCKED` | 2026-12-18 | Host lacks CUDA GPU (`3.25 GB` RAM free) & PyTorch R2 CDN timed out locally; complete Colab Free T4 notebook `YOLO26s_and_PatchCore_Colab_GPU.ipynb` + `colab_train_pipeline.py` ready for 1-click GPU run |
| Standardized backend integration connected | `IMPLEMENTED` | 2026-12-18 | Connected cleanly via `registry_bridge.py`, `known_defects.py` (`YOLO26s` name detection + safe fallback), `anomaly.py` (`ai_model_root` WideResNet ONNX resolution) (`65/65` backend tests passed) |
| Evaluation metrics recorded on held-out industrial test split | `PENDING` | — | Awaits real dataset & GPU training; see [../../ai-model/docs/MODEL_EVALUATION_REPORT.md](../../ai-model/docs/MODEL_EVALUATION_REPORT.md) |

---

## 3. Dependencies

- `DATASET_RESEARCH.md` selection completed.
- `04_TECH_STACK.md` AI/ML stack confirmed.
- Inference schema confirmed in `docs/backend/API_INTEGRATION.md`.

---

## 4. Acceptance Criteria

- [ ] Reproducible inference script passes all checks in `docs/13_TESTING.md` (Section 1).
- [ ] Model weights path and environment variables documented in `.env.example` / `ai-model/README.md`.
- [ ] All reported metrics and sample outputs are directly observed from executed runs.

---

## 5. Experiment & Evaluation Log

> **Rule**: Never log estimated or fabricated accuracy numbers. Only record runs actually executed.

| Run ID | Model / Approach | Dataset Split | Verified Metrics | Avg Latency (ms) | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| *No runs yet* | — | — | — | — | — |
