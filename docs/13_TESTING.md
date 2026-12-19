# 13 — Testing Plan & Verification Checklists

> **Ownership**: Shared (`Developer 1 — Shoaib Pathan`: AI/ML verification + Backend tests; `Developer 2`: Frontend tests; Both: E2E)  
> **Rule**: Never check off a test or report it as passing unless it was actually executed after the final edit and observed to pass.

---

## 1. AI / ML Verification (`ai-model/tests/` — Developer 1: Shoaib Pathan)

Category A (unit & pipeline verification) passed (**`15 passed in 48.46s`, `0` failed, `0` skipped**). Real local CPU verification also ran (`ai-model/reports/real_inference_verification.json`): pretrained COCO `yolo26s.pt`/`yolo26s.onnx` (not a defect model), `WideResNet50-2` layer2+3 ONNX extractor, and `8` approved PatchCore banks. Category B defect-specific GPU-trained YOLO and live cross-module browser E2E remain **not verified**: no defect-specific YOLO checkpoint exists, custom fine-tuning was not performed, and Plastic Shampoo Bottle is Cloudflare-gated. Full evidence and honest boundaries: [TEST_REPORT.md](TEST_REPORT.md), [ML_MODEL_DOCUMENTATION.md](ML_MODEL_DOCUMENTATION.md), [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

- [x] Multi-product profiles (`6` families + extensibility), defect taxonomy (`taxonomy.py`), manifest SHA-256 verification, strict PatchCore product/view isolation, and version rollback pass cleanly.
- [x] Dataset license/annotation/duplicate-leakage validators (`yolo_validator.py`, `patchcore_validator.py`) reject missing files, out-of-bounds boxes, `train/good` contamination, and SHA-256/dHash leakage.
- [x] Preprocessing (`preprocessing.py`), ONNX Runtime `YOLO26s` `[1, 300, 6]` & `[4+nc, N]` decoder (`_decode_predictions` + `letterbox_rgb`), `mask_to_yolo_bboxes()` justification rules, approved `BTAD`/`VisA`/`Shampoo Bottle` split preparation & SHA-256/dHash leakage guards (`prepare_approved.py`), `WideResNet50-2` ONNX extractor contract (`backbone_onnx.py`), validation-calibration->test evaluator (`calibrate_and_evaluate_patchcore_bank`), Colab Free T4 notebook verification, 6-family `public_catalog.py` coverage honesty, `mAP@50` / `mAP@50-95` evaluator, calibration (`mm_per_px`), and feedback curation pass (`15 passed`).
- [x] `ai-model` unit/pipeline tests pass; real local CPU artifacts verified (`yolo26s` `.pt`/`.onnx` COCO-80 loaded/ran; WideResNet feature `[784,384]`; 8 approved PatchCore banks checksum-matched, real good/defect samples ran with valid PNG heatmaps). Evidence: `ai-model/reports/real_inference_verification.json`.
- [ ] Defect-specific trained YOLO (`best.pt` / `.onnx`) evaluated on untouched industrial test splits; no defect checkpoint exists and custom fine-tuning was not performed.

---

## 2. Backend Testing (`backend/tests/` — Developer 1: Shoaib Pathan)

Verified in `backend/tests/` against PostgreSQL 16 (`manufacturing_inspection_test`) using `app.dependency_overrides` for isolated storage (`tmp_path`) and explicit AI/ML test doubles (`[IMPLEMENTED]` / `[VERIFIED]` for backend behavior; live `ai-model/` weights and live Supabase remain blocked externally):

- [x] `GET /health` returns `200 OK` with PostgreSQL connectivity (`database: "connected"`), request ID, and envelope metadata.
- [x] Product CRUD & `REF-01` reference uploads (`GET/POST /api/v1/products`, `GET/PATCH/DELETE /api/v1/products/{product_id}`, `POST /api/v1/products/{product_id}/reference-images`) validate multipart `images`, enforce MIME/magic/decode/size limits, and preserve `not_ready` status without silent readiness promotion.
- [x] `POST /api/v1/inspections` rejects non-image files, MIME/extension spoofing, oversized uploads, and unsupported `ip_camera` sources, accepts valid image uploads, persists PostgreSQL records, dispatches processing, and returns `202 Accepted`.
- [x] Quality Score calculation stays strictly bounded in `[0, 100]` (`backend/app/services/quality_rules/engine.py`) and enforces configurable `PASS` / `FAIL` / `MANUAL_REVIEW` thresholds, severity penalties, critical-defect fail overrides, and unknown-anomaly escalation.
- [x] `GET /api/v1/inspections` and `GET /api/v1/batches` support filtering and pagination envelopes; `GET /api/v1/inspections/{id}` and `GET /api/v1/reports/{report_id}` return `404` for unknown IDs.
- [x] Human Review (`POST /api/v1/inspections/{id}/review`, `GET /api/v1/inspections/{id}/reviews`, `GET /api/v1/feedback-dataset`), Root Cause (`GET /api/v1/inspections/{id}/root-cause`), Dashboard (`GET /api/v1/dashboard/overview`), Analytics (`GET /api/v1/analytics/defects`), and Predictive Quality (`GET /api/v1/analytics/predictive-quality`) enforce honest unavailable/sufficiency gates and immutable audit history.
- [x] ReportLab PDF generation (`POST /api/v1/reports`, `GET /api/v1/reports/{report_id}`), approved `YOLO26s` + `PatchCore` registry orchestration & incompatible-family `MANUAL_REVIEW` fallback (`test_approved_model_registry_integration.py`), 4-bucket Supabase mock routing + `0003` PostgreSQL metadata, signed local download URLs (`GET /api/v1/storage/{storage_key}`), and 12-step public-dataset demo (`GET /api/v1/product-families`, `GET /api/v1/demo/samples`, `run_public_demo_e2e.py`) pass cleanly (**`65 passed, 0 failed, 0 skipped`** on `manufacturing_inspection_test`).
- [ ] Live end-to-end backend + real `ai-model/` (YOLO + PatchCore weights) + live Supabase + frontend integration verification (pending external model artifacts, cloud credentials, and Dev 2 frontend delivery).

---

## 3. Frontend Testing (`tests/frontend-tests/` — Developer 2: Frontend Developer)

> **Status note (2026-12-19)**: Frontend source and Vitest files are present under `frontend/` (`frontend/src/test/*.test.tsx`), but frontend tests, build, and live browser E2E were **not executed** in this verification. The boxes below remain unchecked until Dev 2 runs and records actual results.

- [ ] Dashboard loads KPIs and recent inspections cleanly (including empty-state UI when DB has 0 records).
- [ ] Image Upload accepts valid images, displays preview, and blocks invalid file types/oversized files with clear feedback.
- [ ] Camera Capture opens webcam stream, captures snapshot, and handles denied/missing camera permissions gracefully.
- [ ] Processing spinner renders during inspection submission and recovers cleanly on API errors.
- [ ] Results screen accurately aligns bounding-box overlays across desktop and smaller viewports (responsive scaling check).
- [ ] Quality Score (`0–100`) and `PASS`/`FAIL` badge render accurately.
- [ ] Inspection History filters update table results properly.
- [ ] Inspection Report page renders cleanly and Print/Download works without broken images.

---

## 4. API Integration Testing (`Developer 1 + Developer 2`)

- [ ] CORS allows Frontend dev origin (`http://localhost:5173` / `:3000`) to call Backend APIs.
- [ ] Multipart form field names match between Frontend `FormData` and Backend endpoint parameters.
- [ ] Image URLs returned by Backend (`original_image_url`, `annotated_image_url`) resolve in browser `<img>` tags.
- [ ] Defect class keys returned by AI model match Backend severity table and Frontend color/label map.

---

## 5. End-to-End (E2E) Testing (`Developer 1 + Developer 2`)

- [ ] **E2E-01 (Clean Product Upload)**: Upload defect-free image → AI detects 0 defects → Score high (`PASS`) → Saved in history → Report viewable.
- [ ] **E2E-02 (Defective Product Upload)**: Upload scratched/cracked/dented image → AI detects & highlights defects → Score reduced (`FAIL`) → Saved in history → Report viewable.
- [ ] **E2E-03 (Camera Capture Flow)**: Capture image from live camera → Inspect → Results + Score + PASS/FAIL + Report verified.
