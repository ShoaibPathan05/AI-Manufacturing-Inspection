# Backend Task Checklist

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)  
> **Team Structure**: **2 Developers Only** (`Dev 1 — Shoaib Pathan` + `Dev 2 — Frontend Developer`; no Developer 3 / no separate AI/ML developer).  
> **Status Tracking Rule**: Every completed or logical implementation task must be verified with actual tests and immediately logged in `BACKEND_PROGRESS.md`, `PROJECT_STATUS.md`, `NEXT_TASKS.md`, and `CHANGELOG.md`. Keep Frontend approval (`TEAM_APPROVAL_DEV2.md`) and external AI/Supabase dependencies accurately separated from completed backend work.

---

## 1. Immediate MVP Tasks (Must-Have for Core Demo)

- [x] `TASK-001`: Read both updated PDF specs, inspect repo, document `API_CONTRACT.md`, `BACKEND_ARCHITECTURE.md`, `BACKEND_PLAN.md`, `BACKEND_PROGRESS.md`, `API_INTEGRATION.md`, `BACKEND_TASKS.md`, `backend/AGENTS.md`, `backend/README.md`, `backend/.env.example`. *(Verified 2026-12-18)*
- [ ] `TASK-002`: Confirm Open Questions (`OQ-01`..`OQ-08` & `STG-01` — Dev 1 + Dev 2; `REF-01` multipart field `images` — Dev 2) in `docs/shared/API_CONTRACT.md` (`v1.1-IMPL`), `docs/shared/OPEN_QUESTIONS_DECISIONS.md`, and `docs/shared/TEAM_APPROVAL_TRACKER.md` *(Backend baseline implemented & tested; Dev 2 Frontend compatibility sign-off still `PENDING_APPROVAL` — never fabricated)*.
- [x] `TASK-003`: Pin Python 3.11+ dependencies in `backend/requirements.txt`, implement `app/core/config.py` and structured `app/core/logging.py`. *(Verified 2026-12-18 — 10 unit tests passed; requirements dry-run resolved all pins)*
- [x] `TASK-004`: Configure PostgreSQL connection in `app/db/base.py` and `app/db/session.py` (`get_db`, `session_scope`) *(Verified 2026-12-18 — PostgreSQL 16.16 `postgresql-x64-16` running on `127.0.0.1:5432`, gitignored `backend/.env` configured, `SELECT 1` & `check_database_connectivity()` passed on `manufacturing_inspection` & `manufacturing_inspection_test`; `BLK-005` resolved)*.
- [x] `TASK-005`: Implement all 16 UUID-keyed SQLAlchemy 2 models, 8 contract enums, constraints, and indexes in `app/models/`. *(Verified 2026-12-18 — 3 model unit tests passed)*
- [x] `TASK-006`: Configure Alembic (`alembic.ini`, `migrations/env.py`), generate `0001_initial_schema.py`, and build idempotent `app/db/seed.py` *(Verified 2026-12-18 — `alembic upgrade head` applied `0001_initial_schema` to `manufacturing_inspection` (`17` tables), `alembic current` -> `0001_initial_schema (head)`, and full `pytest` suite passed `45/45` incl. live up/down/idempotent-seed test on `manufacturing_inspection_test`; dev DB left clean/unseeded)*.
- [x] `TASK-007`: Build FastAPI `app/main.py`, `/api/v1` router, `GET /health`, `request_id` middleware, CORS, and standard `{data, meta}` / `{error, request_id}` envelopes. *(Verified 2026-12-18 — 5 FastAPI integration tests + live Uvicorn `/health` probe passed)*
- [x] `TASK-008`: Implement secure image upload validator, 4-bucket storage adapters + PostgreSQL `0003` metadata, `StorageDep`, `GET /api/v1/storage/{storage_key:path}`, and rollback cleanup *(Verified locally & with Supabase mocks 2026-12-18; live cloud Supabase Storage `BLOCKED` pending real credentials)*.
- [x] `TASK-009`: Implement Product endpoints (`GET/POST /api/v1/products`, `GET/PATCH/DELETE /api/v1/products/{product_id}`, `POST /api/v1/products/{product_id}/reference-images` with `images` multipart field & rollback) *(Verified 2026-12-18 against PostgreSQL; Dev 2 formal sign-off on `REF-01` remains `PENDING_APPROVAL`)*.
- [x] `TASK-010`: Implement Batch endpoints (`GET/POST /api/v1/batches`) *(Verified 2026-12-18 against PostgreSQL; Dev 2 formal sign-off on `OQ-02` remains `PENDING_APPROVAL`)*.
- [x] `TASK-011`: Implement `POST /api/v1/inspections` (`202 Accepted`), background inspection worker (`queued -> processing -> completed/failed`), `GET /api/v1/inspections/{inspection_id}`, and `GET /api/v1/inspections` history filters *(Verified 2026-12-18)*.
- [x] `TASK-012`: Implement deterministic Severity & Damage Measurement service (`affected_area_px`, `affected_area_ratio`, `affected_area_mm2=null` without calibration, 4-tier severity) *(Verified 2026-12-18)*.
- [x] `TASK-013`: Implement deterministic Quality Score (`0–100`) & `PASS`/`FAIL`/`MANUAL_REVIEW` engine + `GET/PATCH /api/v1/settings/quality-rules` with rule versioning *(Verified 2026-12-18)*.
- [x] `TASK-014`: Implement `GET /api/v1/dashboard/overview` for dashboard KPIs, recent inspections, defect distribution, batch trend, and line/camera summary *(Verified 2026-12-18)*.
- [x] `TASK-015`: Implement `POST /api/v1/inspections/{inspection_id}/review` & `GET /reviews` preserving immutable AI results and writing `inspection_reviews` + `feedback_dataset_items` *(Verified 2026-12-18)*.
- [x] `TASK-016`: Write MVP unit, integration, ML pipeline/adapter, approved model registry orchestration, multi-bucket, 12-step public-dataset demo (`GET /api/v1/product-families`, `GET /api/v1/demo/samples`), governance/readiness, and security tests (`76 passed, 1 warning` backend + `15 passed` `ai-model`) and export `backend/openapi.json` (`53` paths, `167` schemas, `298,665` bytes) *(Verified 2026-12-19)*.

---

## 2. Required AI/ML & Full Integration Tasks

- [x] `TASK-101`: Implement modular AI orchestrator (`app/integrations/ai_model/orchestrator.py`) supporting independent model availability, timeout isolation, and `model_runs` logging without fabricating outputs *(Verified with real `unavailable` mode, registry bridge, and explicit test doubles; real CPU artifact runtime verified separately)*.
- [ ] `TASK-102`: Integrate live YOLO known-defect detector (`app/integrations/ai_model/known_defects.py`) *(Adapter, normalization, and pretrained COCO `yolo26s.pt`/`.onnx` CPU runtime verified 2026-12-19 with `0` detections on a real sample; **BLOCKED** because no defect-specific `best.pt` exists and custom YOLO fine-tuning was not performed. COCO classes are never relabeled as defects)*.
- [x] `TASK-103`: Integrate unknown-anomaly PatchCore path (`app/integrations/ai_model/anomaly.py`) + product memory-bank builder *(Verified 2026-12-19: 8 approved profile-isolated PatchCore banks checksum-matched and ran on CPU with real good/defect samples and valid heatmaps; no family is `READY` and several banks have weak test recall/FPR)*.
- [ ] `TASK-104`: Execute live integration test with Developer 2's Frontend (`frontend/`) and integrated `ai-model/` pipeline covering the full Definition of Done journey *(Backend E2E verified via FastAPI `TestClient` + PostgreSQL 16.16; frontend source exists but live browser E2E/build/tests were not run in this verification; Dev 2 sign-off pending)*.

---

## 3. Stretch Features (Implemented Behind Contract Boundaries)

- [x] `TASK-201`: Implement dual-model YOLO + PatchCore traceability & `model_summary.models` rules keeping known detections & unknown anomalies separately traceable *(Verified 2026-12-18 with test doubles)*.
- [x] `TASK-202`: Implement `POST /api/v1/reports` (`202`) & `GET /api/v1/reports/{report_id}` with ReportLab PDF generation (`%PDF-`) and signed download URLs *(Verified 2026-12-18)*.
- [x] `TASK-203`: Implement `GET /api/v1/analytics/defects` (trends, breakdowns, severity & batch/line comparisons) *(Verified 2026-12-18)*.
- [x] `TASK-204`: Implement `GET /api/v1/inspections/{inspection_id}/root-cause` (telemetry & cohort joins, `"possible contributing factor"`, `insufficient_data` fallback) *(Verified 2026-12-18)*.
- [x] `TASK-205`: Implement `GET /api/v1/analytics/predictive-quality` (rolling baselines, chronological train/val split, `insufficient_data` gate) *(Verified 2026-12-18)*.
- [x] `TASK-206`: Implement JWT auth mode + `AUTH_MODE=demo`, RBAC (`admin`, `supervisor`, `operator`, `inspector`), `factory_id` query scoping, and rate limiting on inspection/report routes *(Verified 2026-12-18 in `test_security_and_storage_api.py`)*.

---

## 4. Future Improvements (Post-Hackathon / Demo-Only Scope)

- [ ] `TASK-301`: Production-grade IP camera / RTSP fleet ingestion & `cameras` / `production_lines` / `machines` / `sensor_readings` management endpoints (documented in `API_CONTRACT.md` first).
- [ ] `TASK-302`: Calibrated physical damage measurement (`affected_area_mm2`) with camera calibration profiles and perspective correction.
- [ ] `TASK-303`: Optional AI Copilot (`read-only` tool calling: `get_inspection`, `get_batch_summary`, `get_defect_trends`, `get_possible_root_causes`, `get_quality_rules`) with audit logging & cost controls.
- [ ] `TASK-304`: Versioned dataset curation & offline retraining pipeline (`feedback_dataset_items` -> holdout evaluation -> approval -> deploy/rollback).
- [ ] `TASK-305`: WebSocket live status updates preserving the polling inspection schema.
