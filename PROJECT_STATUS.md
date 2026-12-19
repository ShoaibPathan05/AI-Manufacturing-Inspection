# PROJECT_STATUS.md — Project Progress Dashboard

> **Project**: AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System (PS25)  
> **Last Updated**: 2026-12-19  
> **Current Verdict**: `READY_WITH_LIMITATIONS` — local backend, PostgreSQL schema, approved CPU inference runtime, and local demo are verified; live browser/frontend E2E and live Supabase are unverified, and no product family is `READY`.  
> **Team Structure**: **2 Developers Only** — **Developer 1 (Shoaib Pathan)**: Backend, Database, Architecture/API, AI/ML Integration Coordination, Final Backend Decisions · **Developer 2 (Frontend Developer)**: Frontend Architecture/UI, API Integration, Frontend Compatibility Approval. *(No Developer 3 and no separate AI/ML developer.)*

---

## 1. Verified Snapshot (2026-12-19)

| Area | Verified State | Evidence |
| :--- | :--- | :--- |
| Backend API | FastAPI + PostgreSQL `16.16`; OpenAPI `53` paths, `167` schemas, `298,665` bytes | [`backend/openapi.json`](backend/openapi.json); [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) |
| Database | Alembic head `0006_video_inspection_tables`; **31 application tables** + `alembic_version` = `32` public tables on both dev and test DBs | [`docs/DATABASE_DOCUMENTATION.md`](docs/DATABASE_DOCUMENTATION.md) |
| Backend tests | **`76 passed, 1 warning in 123.56s`**; `0` failed, `0` skipped | `backend/` full pytest suite against `manufacturing_inspection_test` |
| `ai-model` tests | **`15 passed in 48.46s`** | `ai-model/tests` with `PYTHONPATH=ai-model/src` |
| Local ML runtime | CPU ONNX Runtime verified: COCO-pretrained `yolo26s.pt`/`yolo26s.onnx`, `WideResNet50-2` layer2+3 extractor, and all `8` approved PatchCore banks | [`ai-model/reports/real_inference_verification.json`](ai-model/reports/real_inference_verification.json) |
| Datasets | VisA + BTAD raw archives verified locally; `7,556` prepared PatchCore images and `926` derived VisA YOLO images; `13,361` raw downloaded images | [`ai-model/manifests/dataset_inventory.json`](ai-model/manifests/dataset_inventory.json); [`docs/DATASET_PROVENANCE.md`](docs/DATASET_PROVENANCE.md) |
| Model readiness | `electronic_pcbs=LIMITED`; `plastic_products=PROXY_ONLY`; remaining 4 families `INSUFFICIENT_REFERENCE_DATA`; **no family `READY`** | Model readiness API inspection; [`docs/ML_MODEL_DOCUMENTATION.md`](docs/ML_MODEL_DOCUMENTATION.md) |
| Defect YOLO | `0` approved defect-specific YOLO manifests; pretrained `yolo26s` is a COCO-80 general detector, not a defect model | `inspect_model_health`: `yolo_defect_ready=false` |
| Local storage | `STORAGE_BACKEND=local`; signed local media retrieval verified | Backend tests and demo evidence |
| 12-step demo | Exit `0`; synthetic fixture demo output (`is_real_dataset=false`, `decision=FAIL`, `quality_score=40.0`, `review_count=1`) | `backend/scripts/run_public_demo_e2e.py`; [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md) |
| Frontend | Source present under `frontend/` (React/Vite/TS, API client, Vitest files); **live browser E2E/build/tests were not executed in this verification** | [`docs/FRONTEND_INTEGRATION_GUIDE.md`](docs/FRONTEND_INTEGRATION_GUIDE.md) |
| Supabase | Deferred/disabled; local storage active; live cloud unverified | [`docs/FUTURE_SUPABASE_MIGRATION.md`](docs/FUTURE_SUPABASE_MIGRATION.md) |

### Family Readiness

| Family | Readiness | Notes |
| :--- | :--- | :--- |
| `electronic_pcbs` | `LIMITED` | 4 approved VisA PCB PatchCore banks; measured test recall is weak for several banks |
| `plastic_products` | `PROXY_ONLY` | 4 approved BTAD/VisA-capsule PatchCore proxy banks; not target-SKU validation |
| `metal_components` | `INSUFFICIENT_REFERENCE_DATA` | No approved family-specific model/profile |
| `automotive_parts` | `INSUFFICIENT_REFERENCE_DATA` | No approved family-specific model/profile |
| `textile_fabric` | `INSUFFICIENT_REFERENCE_DATA` | No approved family-specific model/profile |
| `bottles_packaging` | `INSUFFICIENT_REFERENCE_DATA` | Plastic Shampoo Bottle dataset is Cloudflare-gated and not downloaded |

---

## 2. Component Status

- **Backend / Database**: Implemented and locally verified. Auth (`demo` and `jwt`), RBAC, products, reference images, batches, async inspections, quality scoring, human review audit, feedback queue, root cause, predictive quality, dashboard, analytics, ReportLab reports, video inspection, model/dataset/admin governance APIs, and local signed storage are covered by the passing backend suite.
- **AI/ML integration**: Real CPU ONNX inference and 8 approved PatchCore banks verified. COCO YOLO is loadable but not a defect detector. No family is `READY`; no public API workflow promotes a product reference profile to `READY`.
- **Datasets**: VisA (`CC BY 4.0`) and BTAD (`CC BY-SA 4.0`) downloaded, prepared, and validated locally. Plastic Shampoo Bottle (`CC BY 4.0`) blocked by Mendeley/Cloudflare gate; no synthetic substitute used. Unapproved datasets were not downloaded.
- **Frontend**: Source is present in `frontend/`, including React/Vite/TS app code, API integration code, and Vitest test files. `frontend/README.md` still displays a stale `NOT INITIALIZED` status. This verification did not run frontend tests/build or a live browser E2E and did not modify `frontend/`.
- **Documentation**: Required project docs and traceability records are present; historical planning docs marked `PROPOSED` are superseded by the current document set where they conflict.

---

## 3. Real vs Mock / Evidence Boundaries

- **Real local evidence**: PostgreSQL queries and migrations, backend HTTP integration tests, VisA/BTAD archives and prepared splits, approved PatchCore manifests and NPZ banks, CPU ONNX model runs, and `real_inference_verification.json`.
- **Synthetic / test-double evidence**: The 12-step demo uses `sample_origin="synthetic_demo_fixture"` and `is_real_dataset=false`, plus test doubles. It verifies backend orchestration and reporting, not real model accuracy.
- **Single-sample CPU observations** in `real_inference_verification.json` are runtime smoke evidence only and do not replace held-out test metrics in the manifests.
- **Unverified / not executed**: live browser/frontend E2E, frontend build/test execution, live Supabase Storage/auth, custom defect YOLO training, GPU training, Plastic Shampoo Bottle preparation, calibrated `mm²`, and production-grade accuracy.

---

## 4. Pending Work and Blockers

| ID | Item | Owner | Status / Impact |
| :--- | :--- | :--- | :--- |
| `BLK-001` | Legacy planning docs still carry historical `PROPOSED` statuses | Dev 1 + Dev 2 | Superseded by current docs where conflicting; historical context retained |
| `BLK-002` | No defect-specific trained YOLO checkpoint exists | Dev 1 | `yolo_defect_ready=false`; COCO classes are never mapped to defects |
| `BLK-003` | Dev 2 formal contract sign-off and live browser E2E verification | Dev 2 | Frontend source exists; `TEAM_APPROVAL_DEV2.md` remains `PENDING_APPROVAL`; E2E unrun |
| `BLK-004` | Plastic Shampoo Bottle dataset download gate | Dev 1 / User | No local archive or images; `bottles_packaging` has insufficient reference data |
| `BLK-005` | No product family is `READY`; no public READY-profile promotion workflow | Dev 1 | Honest readiness is `LIMITED`, `PROXY_ONLY`, or `INSUFFICIENT_REFERENCE_DATA` |
| `BLK-006` | Live Supabase Storage/auth | Dev 1 | Deferred/disabled by design; local filesystem storage is active |
| `BLK-007` | Camera physical calibration | Dev 1 | `affected_area_mm2` stays `null` unless verified `calibrated=true` + `mm_per_px` config exists |

---

## 5. Documentation Traceability

| Field | Value |
| :--- | :--- |
| **Status** | `READY_WITH_LIMITATIONS` for local-first demo |
| **Location** | Repository root and `docs/`; required docs listed in `docs/DEMO_GUIDE.md` and below |
| **Verification** | Backend `76 passed, 1 warning in 123.56s`; `ai-model` `15 passed in 48.46s`; live schema `31` application tables + `alembic_version`; 12-step demo exit `0`; real CPU inference report present |
| **Evidence** | [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md), [`ai-model/reports/real_inference_verification.json`](ai-model/reports/real_inference_verification.json), [`backend/openapi.json`](backend/openapi.json), manifests under `ai-model/manifests/` |
| **Issues** | See [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md) and [`docs/14_KNOWN_ISSUES.md`](docs/14_KNOWN_ISSUES.md) |
| **Dependencies** | Local PostgreSQL `16.16`; Python `3.11.9`; local model runtime; approved datasets; Dev 2 frontend verification/sign-off; optional future Supabase activation |
| **Real vs Mock** | Real CPU/datasets/DB evidence is separate from synthetic demo fixtures, test doubles, and mocked Supabase routing |

**Required Docs**: [`docs/backend/BACKEND_ARCHITECTURE.md`](docs/backend/BACKEND_ARCHITECTURE.md), [`docs/DATABASE_DOCUMENTATION.md`](docs/DATABASE_DOCUMENTATION.md), [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md), [`docs/ML_MODEL_DOCUMENTATION.md`](docs/ML_MODEL_DOCUMENTATION.md), [`docs/DATASET_PROVENANCE.md`](docs/DATASET_PROVENANCE.md), [`docs/LOCAL_SETUP_GUIDE.md`](docs/LOCAL_SETUP_GUIDE.md), [`docs/FRONTEND_INTEGRATION_GUIDE.md`](docs/FRONTEND_INTEGRATION_GUIDE.md), [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md), [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md), [`docs/FUTURE_SUPABASE_MIGRATION.md`](docs/FUTURE_SUPABASE_MIGRATION.md), [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md).
