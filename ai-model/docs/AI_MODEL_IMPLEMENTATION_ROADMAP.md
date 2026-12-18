# AI / ML Model Implementation Roadmap

> **Owner**: Developer 1 — Shoaib Pathan  

| Phase | Scope | Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| Phase 1–2 | Hardware/dependency audit + backend adapter & storage inspection | `IMPLEMENTED` / Verified | Inspected CPU/RAM/CUDA/packages + `backend/app/integrations/ai_model/*` |
| Phase 3 | Multi-product profiles (6 families + extensibility), taxonomy, manifest registry | `IMPLEMENTED` / `TESTED_WITH_MOCKS` | `ai-model/tests/test_registry_and_profiles.py` |
| Phase 4–5 | Dataset license research (`DATASET_COLLECTION_AND_ANNOTATION_PLAN.md`) & validators | `IMPLEMENTED` / `TESTED_WITH_MOCKS` | `ai-model/tests/test_datasets_and_validators.py` |
| Phase 6 | YOLO training CLI, ONNX Runtime decoder, annotated JPEG evidence, eval metrics | `IMPLEMENTED` / `TESTED_WITH_MOCKS` | `ai-model/tests/test_pipelines_and_metrics.py` |
| Phase 7 | Train & validate real YOLO model on vetted dataset | `BLOCKED` | Awaits GPU/Colab setup & approved dataset download |
| Phase 8 | PatchCore coreset + Anomalib training/eval, validation calibration, PRO@0.30, heatmap PNG | `IMPLEMENTED` / `TESTED_WITH_MOCKS` | `ai-model/tests/test_pipelines_and_metrics.py` |
| Phase 9–10 | Train & calibrate real product-specific PatchCore banks on real samples | `BLOCKED` | Awaits real clean/defective product images + `anomalib` GPU environment |
| Phase 11–13 | Backend registry bridge, product quality rules override, 4-bucket Supabase + DB metadata | `IMPLEMENTED` / `TESTED_WITH_MOCKS` | `test_multi_product_and_storage_metadata.py` (`TESTED_WITH_MOCKS` for Supabase; PostgreSQL local E2E verified) |
| Phase 14–17 | Separated test suites, docs, OpenAPI & Frontend handoff readiness | `IN_PROGRESS` | Completed in current pass |
