# Video Inspection, Object Detection & PatchCore Repair Report

> **Project**: AI Manufacturing Inspection (Inspectra)
> **Scope**: Root-cause audit, video decoding/tracking fixes, YOLO26s ONNX & PatchCore WideResNet50-2 integration, multi-observation aggregation, frontend stage/profile wiring, and full end-to-end test verification.

---

## 1. Root-Cause Audit Findings & Before/After Pipeline

| # | Problem Found | File & Function Responsible | Why Current Implementation Failed | Implemented Correction | Verification Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | YOLO26s ONNX failed to initialize in video processor | `backend/app/services/video/processor.py` (`extract_and_track_products`) & `ai-model/src/ai_model/yolo/onnx_runner.py` (`OnnxYoloDetector.__init__`) | `processor.py` called `OnnxYoloDetector(Path(yolo_onnx_path))` without the required `class_mapping` keyword argument, raising `TypeError` silently caught into `yolo_detector = None`. | Made `class_mapping` optional in `OnnxYoloDetector` (auto-parsing embedded `names` COCO metadata from `.onnx`), added `get_cached_yolo_detector`, and gated COCO localization to compatible categories (`bottles_packaging` / unspecified) so PCBs/industrial textures avoid bogus COCO hits. | **VERIFIED** |
| 2 | Single-frame border contour fallback locked onto static edge sliver | `backend/app/services/video/processor.py` (`_detect_conveyor_contours` / `_detect_temporal_foreground`) | Comparing a single frame to its outer 1px border median missed moving conveyor objects and repeatedly locked onto static corner shadows (e.g. `(0.0, 0.95, 0.18, 0.05)` as a fake `PRODUCT-0001`). | Added multi-frame median temporal background estimation (`_build_temporal_background_small`), morphological foreground separation (`_detect_temporal_foreground`) with Gaussian-halo trim (`3x3` erode), strict tight cropping (`_crop_to_jpeg_bytes`), and edge-sliver rejection (`_is_plausible_product_box`). | **VERIFIED** |
| 3 | PatchCore did not execute on video tracks & omitted Normal heatmaps | `backend/app/workers/video_worker.py`, `backend/app/integrations/ai_model/anomaly.py`, `backend/app/integrations/ai_model/contracts.py` | Video uploads without a selected `product_profile` fell back to auto-created `VIDEO-*` products with `NOT_READY`; `anomaly.py` omitted heatmaps when `is_anomalous=False`. | Added `evidence_heatmap_bytes` and `status_label` on all successful PatchCore runs (Normal and Anomaly Detected); cached ONNX extractors/banks via `get_cached_patchcore_runtime`; exposed `product_profiles` in `/api/v1/models` and selected profiles in `video_worker.py`; preserved honest `Not Evaluated` / `MANUAL_REVIEW` when a compatible memory bank is absent. | **VERIFIED** |
| 4 | Single-crop inspection per track without multi-frame aggregation | `backend/app/services/video/processor.py` (`ObservationCrop`), `backend/app/workers/video_worker.py` | Only one image crop per track was inspected; 6% crop padding also injected dark conveyor borders around detected parts (`254x254` around a `224x224` PCB shifted Normal `0000.JPG` from `0.3446` to `0.8170`). Verified 2x2 sub-tiling inside `visa_pcb1` shifts PatchCore scale (`0.8013` on Normal), so whole-product tight crops are required. | Retained up to 3 sharpest distinct `ObservationCrop` frames per track, tightened foreground crop boundaries, inspected up to 3 crops/track via PatchCore, added multi-observation consensus aggregation (suppressing mild 1-frame outlier when >=3 observations exist and median `< threshold`, flagging split ambiguity as `Uncertain` / `MANUAL_REVIEW`), and saved heatmap/YOLO evidence per track. | **VERIFIED** |
| 5 | `known_defects.py` COCO fallback separation | `backend/app/integrations/ai_model/known_defects.py` | Strict defect-manifest gate returns `unavailable` when only PatchCore manifests exist because generic COCO-pretrained YOLO26s does not recognize industrial scratches/dents/cracks. | Preserved strict `unavailable` defect contract in `known_defects.py`, upgraded `Path A` ONNX runner to `get_cached_yolo_detector`, and ran general COCO localization/annotation cleanly in `processor.py` + `video_worker.py` without relabeling COCO classes as industrial defects. | **VERIFIED** |
| 6 | Incomplete video decoding metrics & stage progress | `backend/app/services/video/processor.py`, `backend/app/workers/video_worker.py`, `backend/app/api/v1/endpoints/videos.py` | No `decoded_frames` / `skipped_frames` / `corrupted_frames` tracking, no explicit failure on 0 decoded frames, hardcoded sampling rate, and static progress. | Added full decoding accounting + `ValueError` on 0 decoded frames, configurable `sample_fps` (`0.5–15.0`), and live PostgreSQL stage/progress streaming (`EXTRACTING_FRAMES` -> `DETECTING_AND_TRACKING` -> `ANALYSING_ANOMALIES` -> `GENERATING_REPORT` -> `COMPLETED`). | **VERIFIED** |
| 7 | Frontend lacked `product_profile`, `sample_fps`, and stage-by-stage UI | `frontend/src/features/inspection/ContinuousScanPage.tsx`, `frontend/src/lib/api/*`, `frontend/src/hooks/useApiQueries.ts`, `frontend/src/types/domain.ts` | Upload form omitted `product_profile` & `sample_fps` and did not render multi-stage progress, observation counts, timestamps, or Normal heatmaps. | Wired `/api/v1/models` Reference Profile dropdown filtered by selected family, added `sample_fps`, 8-stage pipeline progress indicators, observation counts, frame timestamps, `status_label` (`Normal`, `Anomaly Detected`, `Uncertain`, `Not Evaluated`), and uncalibrated PatchCore distance wording. | **VERIFIED** |

---

## 2. Modified & Created Files

### AI / ML (`ai-model/`)
- `ai-model/src/ai_model/yolo/onnx_runner.py` — Optional `class_mapping` with embedded COCO metadata auto-loading, `is_coco_pretrained`, and `@lru_cache` loader (`get_cached_yolo_detector`).
- `ai-model/src/ai_model/patchcore/memory_bank.py` — Cached ONNX extractor & runtime loaders (`get_cached_wrn_extractor`, `get_cached_patchcore_runtime`).

### Backend (`backend/`)
- `backend/app/integrations/ai_model/contracts.py` — Added `annotated_evidence_bytes` & `evidence_heatmap_bytes`.
- `backend/app/integrations/ai_model/anomaly.py` — Uses cached PatchCore runtime and emits `evidence_heatmap_bytes` + `status_label` for all evaluated items.
- `backend/app/integrations/ai_model/known_defects.py` — Uses cached ONNX YOLO loader while keeping honest defect-unavailable behavior when no fine-tuned defect checkpoint exists.
- `backend/app/services/video/processor.py` — Multi-frame decoding/accounting, temporal median background + tight foreground separation, YOLO26s localization gating, multi-observation sharpest crop tracking (`ObservationCrop`), and progress callbacks.
- `backend/app/api/v1/endpoints/videos.py` & `backend/app/services/video/service.py` — Added validated `sample_fps` upload form parameter stored in `summary_json`.
- `backend/app/api/v1/endpoints/models.py` — Added `product_profiles` to registered manifest summary output.
- `backend/app/workers/video_worker.py` — Stage-by-stage progress persistence, multi-observation PatchCore execution & outlier-resilient consensus aggregation, heatmap/YOLO crop saving, and explainable `scoring_breakdown`.
- `backend/tests/integration/test_video_inspection_e2e.py` — Added `test_yolo26s_onnx_autoloads_coco_names_and_runs_inference`, `test_processor_rejects_corrupted_zero_frame_video`, and `test_video_real_normal_vs_anomalous_visa_pcb1_pipeline`.

### Frontend (`frontend/`)
- `frontend/src/types/domain.ts`, `frontend/src/lib/api/endpoints.ts`, `frontend/src/lib/api/services.ts`, `frontend/src/hooks/useApiQueries.ts`, `frontend/src/features/inspection/ContinuousScanPage.tsx` — Added `/api/v1/models` integration, `product_profile` & `sample_fps` controls, live 8-stage pipeline status UI, multi-observation counts, and non-probability score semantics.

---

## 3. Automated Test & Real-Inference Verification Results

| Check | Command | Scope & Data Type | Result |
| :--- | :--- | :--- | :--- |
| Backend full suite | `Set-Location backend; pytest -q` (against `manufacturing_inspection_test`) | Unit + integration + DB + API + video E2E + real ONNX YOLO & PatchCore VisA PCB1 video tests | **79 passed, 1 warning in 28.89s** (`VERIFIED`) |
| AI/ML unit suite | `Set-Location ai-model; .\.venv\Scripts\python.exe -m pytest -q` | YOLO26s ONNX, PatchCore ONNX, memory bank, registry, datasets | **15 passed in 27.55s** (`VERIFIED`) |
| Frontend unit suite & build | `Set-Location frontend; npm test; npm run build` | Vitest suite (`7` files) + `tsc -b && vite build` | **7 test files, 44 tests passed; build succeeded in 8.48s** (`VERIFIED`) |
| Real VisA PCB1 conveyor video (`720x480`, 32 frames) | Direct pipeline run (`extract_and_track_products` + `Orchestrator`) | Real VisA `pcb1/Normal/0000.JPG` + `pcb1/Anomaly/001.JPG` moving across frames against calibrated `patchcore-visa-pcb1-top-down` (`0.415692`) | Decoded `32/32`, sampled `16`, skipped `16`, tracked `2` products; Normal obs scores `[0.40858, 0.406625, 0.507233]` -> aggregated `Normal` / `PASS`; Anomaly obs scores `[0.515481, 0.534112, 0.528443]` -> `Anomaly Detected` / `FAIL`; heatmaps `~188–193 KB` generated for both; RSS `83.7 MB -> 355.4 MB` (`Peak 366.5 MB`) (`VERIFIED`) |
| Real stock conveyor MP4 (`conveyor-background.mp4`) | `extract_and_track_products` (`sample_fps=2.0`) | `1920x1080`, `50.0 fps`, `507` frames | Decoded `507/507` (`4.43s`), sampled `21`, skipped `486`, `corrupted=0`, tracked `10` moving regions (`PRODUCT-0001..0010`) with honest `occluded_or_lost`/`low_confidence` tracking statuses (`VERIFIED` tracking/decoding; defect ground-truth `PARTIALLY VERIFIED` because stock clip is not a labeled factory defect dataset) |

---

## 4. Known Honest Limitations

1. **YOLO26s COCO vs. Defect Classes**: `yolo26s.onnx` uses 80 generic COCO classes (`bottle`, `cup`, `vase`, etc.) and is **not** fine-tuned on industrial defects (`scratch`, `crack`, `dent`). Known defect classification remains honestly marked unavailable until defect-labeled checkpoints are trained.
2. **Supported PatchCore Reference Profiles**: Only calibrated profiles on disk (`visa_pcb1`..`4`, `visa_capsules`, `btad_01`..`03`) produce validated anomaly scores and heatmaps. Uncovered families/profiles return `Not Evaluated` (`MANUAL_REVIEW`) rather than inventing scores.
3. **Uncalibrated Anomaly Scores**: PatchCore `anomaly_score` is an uncalibrated feature-space distance relative to the profile's normal threshold — not a calibrated defect probability percentage.
4. **Conveyor Background / Lighting Sensitivity**: Temporal median foreground tracking cleanly isolates moving objects on conveyor belts without COCO labels, but severe motion blur, heavy static occlusion, or zero-empty-frame stationary piles reduce tracking confidence (`low_confidence` / `occluded_or_lost` -> `MANUAL_REVIEW`).
5. **Cloud Deployment Credentials**: On-disk Render/Vercel deployment files remain uncommitted/paused solely due to missing `RENDER_API_KEY` / `VERCEL_TOKEN` environment variables (out of scope for this local repair verification).

---

## 5. Exact Local Reproduction Commands

```powershell
# 1. AI/ML tests
Set-Location ai-model; .\.venv\Scripts\python.exe -m pytest -q

# 2. Backend tests (requires local PostgreSQL service & manufacturing_inspection_test DB)
Set-Location backend; pytest -q

# 3. Frontend tests and production build
Set-Location frontend; npm test; npm run build
```
