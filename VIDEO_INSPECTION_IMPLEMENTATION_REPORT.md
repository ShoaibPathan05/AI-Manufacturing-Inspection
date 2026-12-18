# VIDEO_INSPECTION_IMPLEMENTATION_REPORT.md

> **Project**: AI Manufacturing Defect Detection & Quality Inspection System (PS25)  
> **Change**: Replace live webcam-based inspection input with uploaded conveyor-belt video inspection  
> **Date**: 2026-12-19

---

## A. What Changed
- Replaced the live webcam inspection requirement with an end-to-end **uploaded conveyor-belt video inspection** pipeline (`MP4`, `AVI`, `MOV`).
- Preserved all existing backend modules, authentication, storage abstraction, quality rules engine, and single-image inspection endpoints without breaking backward compatibility (`InspectionSource.WEBCAM` remains in enum as deprecated).
- Added `VideoInspection` and `TrackedProduct` PostgreSQL tables via Alembic migration `0006_video_inspection_tables`.
- Added local video storage bucket `inspection-videos` under `LocalStorageBackend`.
- Added OpenCV frame sampling, conveyor-belt product detection, IoU + centroid multi-frame tracking, sharpest-crop selection, per-product ML orchestration, explainable scoring, and ReportLab PDF video reporting.
- Kept `frontend/` completely untouched (`git status --short frontend/` empty) and documented frontend changes in [VIDEO_INSPECTION_FRONTEND_INTEGRATION.md](VIDEO_INSPECTION_FRONTEND_INTEGRATION.md).

---

## B. What the Application Can Now Do
1. Accept `.mp4`, `.avi`, and `.mov` conveyor-belt video uploads (`POST /api/v1/videos`) with extension, MIME, size (`250 MB` max), empty-file, and OpenCV decodability checks.
2. Persist videos securely in local storage (`storage/inspection-videos/`) and metadata in PostgreSQL.
3. Start background processing (`POST /api/v1/videos/{video_id}/start` or `auto_start=true`) with live progress (`0–100%`) and status (`UPLOADED`, `QUEUED`, `PROCESSING`, `COMPLETED`, `PARTIALLY_COMPLETED`, `FAILED`).
4. Sample frames at configurable FPS (`sample_fps=2.0`, capped at `max_sampled_frames=120`) to protect CPU/RAM, compute Laplacian sharpness, and detect products using `YOLO26s` ONNX or deterministic conveyor-belt contour detection.
5. Track unique products across frames (`PRODUCT-0001`, `PRODUCT-0002`, ...) without duplicate counting, selecting the sharpest representative crop per product and flagging occlusion/low-sharpness tracking limitations.
6. Run each product crop through `InferenceOrchestrator` (`YOLO26s` + `PatchCore`), compute explainable quality scores and decisions, save crops/evidence/heatmaps locally, persist `Inspection` + `TrackedProduct` rows, and generate a downloadable ReportLab PDF report (`GET /api/v1/videos/{video_id}/report`).

---

## C. What Is Working (Verified by Tests)
- Video upload validation (`.mp4`, `.avi`, `.mov`, invalid extension `400`, empty `400`, corrupted `400`, oversized `413`).
- Multi-frame product tracking, duplicate prevention, sharpest crop selection, and occlusion/blur handling.
- End-to-end PostgreSQL workflow: upload → start → frame extraction → tracking → crop storage → ML orchestration → `TrackedProduct` + `Inspection` persistence → crop image signed retrieval → product list/detail APIs → PDF report generation & download.
- Alembic migration `0006_video_inspection_tables (head)` applied on both `manufacturing_inspection` and `manufacturing_inspection_test`.
- `YOLO26s` ONNX (`yolo26s.onnx`, 36.5 MB) and `WideResNet50-2` PatchCore ONNX (`wideresnet50_2_layer23.onnx`) CPU inference verified via `onnxruntime==1.22.1`.

---

## D. What Is Not Working / Blocked
- **Per-Family PatchCore Memory Banks**: No calibrated `.npz` PatchCore memory banks are registered yet because external public dataset downloads (`BTAD` partial, `Plastic Shampoo Bottle` Cloudflare-gated on Mendeley) are incomplete. Consequently, PatchCore returns `"unavailable"` and products without model evidence receive `MANUAL_REVIEW` (`NOT_ENOUGH_EVIDENCE`).
- **Pre-existing Dataset Count Assertion**: 1 legacy test in `backend/tests/integration/test_public_dataset_demo_and_coverage.py` and 1 in `ai-model/tests/test_mask_converter_and_coverage.py` assert `local_image_count == 0`, which now fails because `1095` real VisA PCB images were extracted to `ai-model/datasets/patchcore/visa_pcb1__top_down` and `visa_pcb2__top_down`.

---

## E. AI/ML Model Details

| Model | Architecture | Checkpoint / Artifact | Purpose | Actual Inference Verified | Limitations |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **YOLO26s** | Ultralytics YOLO26s (120 layers, 9.5M params) | `ai-model/weights/pretrained/yolo26s.pt` & `yolo26s.onnx` | General 80-class COCO object detection & bounding-box localization | Yes (`OnnxYoloDetector` on CPU, `284.96 ms`) | Not fine-tuned on industrial defects (scratches, cracks, dents, solder defects). Does not relabel COCO classes as defects. |
| **PatchCore** | WideResNet50-2 (`layer2` + `layer3`) + Coreset Memory Bank | `ai-model/patchcore_artifacts/backbones/wideresnet50_2_layer23.onnx` | Unsupervised visual anomaly detection & heatmap generation | Backbone feature extraction verified on CPU (`(784, 384)` float32) | Requires per-product/view normal-reference `.npz` memory banks built from clean reference images. |
| **Conveyor Contour Detector** | OpenCV background-border median + morphological contour extraction | Built-in (`backend/app/services/video/processor.py`) | Fallback object localization on conveyor belt when YOLO26s detects 0 COCO classes | Yes (verified in tracking & E2E tests) | Assumes distinct contrast between product and conveyor belt; sensitive to lighting glare and overlapping parts. |

---

## F. Scoring Explanation
- When at least one model (`YOLO` or `PatchCore`) succeeds, `evaluate_quality_decision()` computes a deterministic `0–100` `quality_score` starting at `100.0` and deducting severity-weighted penalties per deduplicated defect/anomaly, comparing against `pass_score_min` (`90.0`) and `manual_review_score_min` (`70.0`) under `quality_rule_version`.
- YOLO confidence and PatchCore anomaly score are **never** averaged together.
- If a product has a tracking limitation (`occluded_or_lost` or `low_confidence`), a `PASS` decision is automatically downgraded to `MANUAL_REVIEW`.
- If **both** YOLO and PatchCore are unavailable (`inference_status != "success"`), `quality_score` is `null`, `scoring_breakdown.status` is `"NOT_ENOUGH_EVIDENCE"`, and `decision` is `MANUAL_REVIEW` with a human-readable `explanation`.

---

## G. Defect Detection Limitations
- Generic `yolo26s.pt` cannot classify industrial scratches, cracks, dents, corrosion, or PCB solder defects without domain-specific fine-tuning.
- Pixel-level anomaly heatmaps and calibrated anomaly thresholds require per-product/view PatchCore memory banks built from clean reference images.
- Detection from conveyor video depends on camera angle, belt contrast, motion blur, frame rate, and product separation.
- No physical `mm²` measurements are claimed (`affected_area_mm2 = null`) without camera calibration.

---

## H. Frontend Integration
- Complete frontend instructions, component checklist, and exact JSON request/response contracts are documented in [VIDEO_INSPECTION_FRONTEND_INTEGRATION.md](VIDEO_INSPECTION_FRONTEND_INTEGRATION.md).
- `frontend/` was not modified.

---

## I. Testing Results
- **Backend Pytest** (`manufacturing_inspection_test`): **`73 passed, 1 failed, 0 skipped`**
  - All video tests passed (`test_video_validation_formats_and_errors`, `test_video_tracking_deduplication_and_occlusion`, `test_video_inspection_end_to_end_workflow`).
  - Only failure: `test_product_families_and_demo_samples_endpoints` expected `local_image_count == 0`, observed `1095` from extracted VisA PCB images.
- **AI-Model Pytest**: **`14 passed, 1 failed, 0 skipped`**
  - Only failure: `test_public_dataset_catalog_licenses_and_six_family_honesty` expected `local_image_count == 0`, observed `1095`.
- **Compile Check**: `python -m compileall -q backend/app ai-model/src` exited `0`.
- **Frontend Untouched**: `git status --short frontend/` returned empty.

---

## J. Changed & Added Files
- **Added**:
  - `backend/app/models/video_inspection.py` — `VideoInspection` & `TrackedProduct` ORM models.
  - `backend/migrations/versions/0006_video_inspection_tables.py` — Alembic migration for video tables.
  - `backend/app/schemas/video.py` — Pydantic v2 DTOs for video upload, start, status, tracked products, and report.
  - `backend/app/services/video/__init__.py`, `validator.py`, `processor.py`, `service.py` — Video validation, OpenCV frame sampling, IoU/centroid tracking, sharpest crop selection, and orchestration service.
  - `backend/app/workers/video_worker.py` — Background worker for video processing, ML inspection, and PDF report generation.
  - `backend/app/api/v1/endpoints/videos.py` — `/api/v1/videos` REST endpoints.
  - `backend/tests/integration/test_video_inspection_e2e.py` — Video validation, tracking, and full E2E PostgreSQL tests.
  - `VIDEO_INSPECTION_FRONTEND_INTEGRATION.md`, `VIDEO_INSPECTION_IMPLEMENTATION_REPORT.md` — Frontend guide and final report.
- **Modified**:
  - `backend/app/models/enums.py` — Added `VideoJobStatus`.
  - `backend/app/models/__init__.py` — Registered `VideoInspection`, `TrackedProduct`, `VideoJobStatus`.
  - `backend/app/services/storage/base.py`, `__init__.py`, `local_storage.py` — Added `BUCKET_INSPECTION_VIDEOS`.
  - `backend/app/services/reports/pdf_builder.py` — Added `build_video_report_pdf()`.
  - `backend/app/api/v1/router.py` — Registered `videos.router`.
  - `backend/openapi.json` — Regenerated (`53` paths, `167` schemas).
  - `backend/tests/unit/test_database_and_models.py` — Added `video_inspections` & `tracked_products` to expected tables.

---

## K. Remaining Requirements for Full Real-World Production
1. Complete `VisA`, `BTAD`, and `Plastic Shampoo Bottle` dataset acquisition and build/calibrate per-family PatchCore `.npz` memory banks.
2. Fine-tune `YOLO26s` on annotated manufacturing defect datasets if defect-specific bounding-box classification is required.
3. Implement the frontend video upload, progress polling, product/defect galleries, and report viewer in `frontend/` per [VIDEO_INSPECTION_FRONTEND_INTEGRATION.md](VIDEO_INSPECTION_FRONTEND_INTEGRATION.md).

---

## L. Final Readiness Verdict
**`READY WITH LIMITATIONS`**

The uploaded conveyor-belt video inspection backend (upload validation, OpenCV frame sampling & tracking, crop storage, ML orchestration, explainable scoring, PostgreSQL persistence, and PDF report generation) is implemented and verified end-to-end (`73/74` backend tests passing, all video tests passing). Live defect-specific classification and PatchCore anomaly heatmaps await domain-specific training/reference memory banks.
