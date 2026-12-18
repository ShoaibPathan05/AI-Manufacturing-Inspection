# Backend Implementation Plan (25-Phase Roadmap)

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)  
> **Team Model**: **2 Developers Only** (`Dev 1 — Shoaib Pathan` + `Dev 2 — Frontend Developer`; no Developer 3 / no separate AI/ML developer).  
> **Primary Specifications**: `Updated_Backend_Developer_Specification.pdf`, `Updated_Frontend_Developer_Specification.pdf`, `docs/shared/API_CONTRACT.md`  
> **Current Stage**: Backend MVP & Analytics/Reports/Security implemented & tested (`60/60` pytest passed, Alembic `0002 (head)` on both local PostgreSQL `16.16` DBs, `backend/openapi.json` exported). **Verified phases**: `18 / 24` implementation phases `VERIFIED` (`BE-03`–`BE-09`, `BE-11`, `BE-15`–`BE-23`, `BE-25`); `BE-02`, `BE-10`, `BE-12` `IMPLEMENTED` (awaiting Dev 2 sign-off / live Supabase / live `ai-model/`); `BE-13`, `BE-14`, `BE-24` `BLOCKED` on missing external `ai-model/` & `frontend/` modules.

---

## Roadmap Overview

All 25 phases follow the exact sequence required to build, verify, and integrate the FastAPI + PostgreSQL backend without breaking shared contracts.

---

### Phase 1 — Repository and Specification Analysis
- **Objective**: Read both updated PDFs completely, inspect the existing repository, identify conflicts/gaps, and prepare backend architecture, contract, agent instructions, folder structure, and tracking docs.
- **Required Files**: `docs/shared/API_CONTRACT.md`, `docs/backend/BACKEND_ARCHITECTURE.md`, `docs/backend/BACKEND_PLAN.md`, `docs/backend/BACKEND_PROGRESS.md`, `docs/backend/API_INTEGRATION.md`, `docs/backend/BACKEND_TASKS.md`, `backend/README.md`, `backend/AGENTS.md`, `backend/.env.example`.
- **Required Implementation**: Documentation and structural preparation only (no application code, no fake outputs).
- **Dependencies**: Both updated PDF specifications and existing repo docs.
- **Expected Output**: Complete backend specification analysis, conflict log, open questions, and session-ready tracking system.
- **Acceptance Criteria**: All 7 backend/shared docs + `backend/AGENTS.md` + `backend/README.md` + root tracking updates match both PDFs accurately.
- **Testing Requirements**: File verification and cross-reference check against PDFs (`VERIFIED`).
- **Current Status**: `VERIFIED` (2026-12-18)

---

### Phase 2 — Backend Architecture Finalization & Open-Question Sign-Off
- **Objective**: Lock the backend folder layout, resolve Open Questions in `docs/shared/API_CONTRACT.md` between Developer 1 (Shoaib Pathan) and Developer 2 (Frontend Developer), and verify Python 3.11+ / PostgreSQL runtime availability.
- **Required Files**: `docs/shared/API_CONTRACT.md`, `docs/backend/BACKEND_ARCHITECTURE.md`.
- **Required Implementation**: Two-developer alignment on auth mode, `/dashboard/overview` & `/analytics/defects` payload shapes, `/reports` filters, and `quality-rules` JSON schema (`OQ-07`/`OQ-08` backend integration contract reviewed by Dev 1, with actual model behavior requiring later technical verification).
- **Dependencies**: Phase 1; two-developer sync (`Dev 1 — Shoaib` + `Dev 2 — Frontend`).
- **Expected Output**: Open questions resolved and locked in `API_CONTRACT.md`.
- **Acceptance Criteria**: Zero unresolved contract ambiguities for MVP endpoints; Python 3.11+ & PostgreSQL connectivity confirmed.
- **Testing Requirements**: `python --version`, PostgreSQL connection check.
- **Current Status**: `IMPLEMENTED` (2026-12-18) — All Open Questions implemented behind `v1.1-PROPOSED (Rev 2)` / `v1.1-IMPL` defaults; `OQ-10` resolved for backend; Dev 2 (Frontend Developer) formal sign-off in `TEAM_APPROVAL_DEV2.md` remains `PENDING_APPROVAL`.

---

### Phase 3 — Environment and Configuration
- **Objective**: Pin Python 3.11+, create `backend/requirements.txt`, implement typed Pydantic settings (`config.py`), structured JSON logging (`logging.py`), and standardize `.env.example`.
- **Required Files**: `backend/requirements.txt`, `backend/.env.example`, `backend/app/core/config.py`, `backend/app/core/logging.py`.
- **Required Implementation**: Settings validation for `DATABASE_URL`, `CORS_ORIGINS`, `STORAGE_BACKEND`, `MAX_UPLOAD_SIZE_MB`, `MODEL_*` settings, `SECRET_KEY`, and environment mode.
- **Dependencies**: Phase 2.
- **Expected Output**: Clean virtualenv install and validated config loading without hardcoded secrets.
- **Acceptance Criteria**: App loads settings from `.env`; missing required secrets fail loudly in non-dev mode; logs include `request_id` without secrets/bytes.
- **Testing Requirements**: Unit tests for config validation and log redaction.
- **Current Status**: `VERIFIED` (2026-12-18) — `backend/requirements.txt`, `app/core/config.py`, `app/core/logging.py`, and `backend/.env.example` implemented; 10/10 unit tests pass; config rejects SQLite and unsupported PostgreSQL driver schemes, logging redacts secrets, and requirement pins resolve with `pip --dry-run`.

---

### Phase 4 — Database Setup
- **Objective**: Configure SQLAlchemy 2 engine, session lifecycle, connection pooling, health probe, and PostgreSQL connectivity (local PostgreSQL or Supabase Postgres).
- **Required Files**: `backend/app/db/__init__.py`, `backend/app/db/base.py`, `backend/app/db/session.py`.
- **Required Implementation**: Async or sync SQLAlchemy 2 engine/session factory, `get_db` dependency, transactional context helper.
- **Dependencies**: Phase 3; running PostgreSQL instance.
- **Expected Output**: Verified DB session factory and `SELECT 1` readiness probe.
- **Acceptance Criteria**: Clean connection creation, proper rollback on exceptions, timezone-aware UTC handling.
- **Testing Requirements**: Integration test verifying DB connection and transaction rollback.
- **Current Status**: `VERIFIED` (2026-12-18) — `app/db/base.py` and `app/db/session.py` implemented with `get_db`, transactional `session_scope`, pooling, and connectivity probe; 4 unit tests pass + live PostgreSQL 16.16 `SELECT 1` & `check_database_connectivity()` verified on `manufacturing_inspection` and `manufacturing_inspection_test` (`BLK-005` resolved).

---

### Phase 5 — SQLAlchemy Models
- **Objective**: Implement all 16 PostgreSQL tables using SQLAlchemy 2 ORM with UUID primary keys, ISO UTC timestamps, JSONB columns, constraints, and indexes.
- **Required Files**: `backend/app/models/__init__.py` plus modular model files (`factory.py`, `user.py`, `product.py`, `batch.py`, `line_machine.py`, `inspection.py`, `defect.py`, `model_run.py`, `quality_rule.py`, `review.py`, `report.py`).
- **Required Implementation**: Tables: `factories`, `users`, `products`, `product_reference_images`, `batches`, `production_lines`, `machines`, `cameras`, `sensor_readings`, `inspections`, `defects`, `model_runs`, `quality_rule_versions`, `inspection_reviews`, `feedback_dataset_items`, `reports`. Unique constraints on `(factory_id, product_code)` and `(factory_id, batch_code)`. Indexes on `factory_id`, `product_id`, `batch_id`, `created_at`, `decision`, `status`, `defect_type`, and `(machine_id, metric_name, recorded_at)`.
- **Dependencies**: Phase 4.
- **Expected Output**: Complete ORM metadata importable by Alembic.
- **Acceptance Criteria**: All relationships, foreign keys, nullable rules, and unique constraints match `BACKEND_ARCHITECTURE.md` and PDF 2 Section 3.
- **Testing Requirements**: Unit tests for model constraints (product/batch uniqueness, cascade/nullable FKs).
- **Current Status**: `VERIFIED` (2026-12-18) — All 16 UUID-keyed SQLAlchemy 2 models and 8 contract enums implemented in `app/models/`; 3/3 metadata/constraint/relationship unit tests pass.

---

### Phase 6 — Alembic Migrations & Seed Data
- **Objective**: Initialize Alembic migrations, generate initial schema migration, and create deterministic seed/demo data script.
- **Required Files**: `backend/alembic.ini`, `backend/migrations/env.py`, `backend/migrations/versions/0001_initial_schema.py`, `backend/app/db/seed.py`.
- **Required Implementation**: Reversible `upgrade()` / `downgrade()` migrations from clean PostgreSQL DB; seed default factory, demo product profiles, default `quality_rule_versions` (`v1`), and optional labeled demo records.
- **Dependencies**: Phase 5.
- **Expected Output**: Clean `alembic upgrade head` on empty DB and idempotent seed script.
- **Acceptance Criteria**: Migrations apply and downgrade cleanly on fresh PostgreSQL database; seed command succeeds repeatedly without duplicate errors.
- **Testing Requirements**: Automated migration up/down test against test PostgreSQL DB.
- **Current Status**: `VERIFIED` (2026-12-18) — `alembic.ini`, `migrations/env.py`, `script.py.mako`, `0001_initial_schema.py`, and idempotent `app/db/seed.py` implemented; offline DDL + 4 seed tests pass; `alembic upgrade head` applied `0001_initial_schema` on `manufacturing_inspection` (`17` tables) and `45/45` pytest passed against `manufacturing_inspection_test` (`BLK-005` resolved).

---

### Phase 7 — Core API Infrastructure
- **Objective**: Implement FastAPI app entrypoint, `/api/v1` router, `GET /health`, `request_id` middleware, CORS, global exception handlers, pagination helper, and standard `{data, meta}` / `{error, request_id}` envelopes.
- **Required Files**: `backend/app/main.py`, `backend/app/api/__init__.py`, `backend/app/api/deps.py`, `backend/app/api/v1/router.py`, `backend/app/core/exceptions.py`, `backend/app/schemas/common.py`.
- **Required Implementation**: Root `GET /health` checking app + DB + model readiness; consistent `400/401/403/404/409/413/422/500` error responses; pagination (`page=1`, `page_size=20`, `max=100`).
- **Dependencies**: Phase 4 & 6.
- **Expected Output**: Running FastAPI server with OpenAPI docs at `/docs` and `/openapi.json`.
- **Acceptance Criteria**: OpenAPI schema matches `API_CONTRACT.md`; every response carries `request_id`; no stack traces leak in 500 errors.
- **Testing Requirements**: Integration tests for `/health`, 404/422 error envelopes, and `request_id` header/body propagation.
- **Current Status**: `VERIFIED` (2026-12-18) — `app/main.py`, `api/deps.py`, `api/v1/router.py`, `core/exceptions.py`, `schemas/common.py` implemented; 5 FastAPI integration tests pass (health ok/degraded, model readiness without path leakage, request ID sanitization, pagination metadata, standard error envelopes) and live Uvicorn `/health` probe passed.

---

### Phase 8 — Product Management
- **Objective**: Implement product profile CRUD and reference-image upload endpoints (`GET/POST /api/v1/products`, `GET/PATCH /api/v1/products/{product_id}`, `POST /api/v1/products/{product_id}/reference-images`).
- **Required Files**: `backend/app/schemas/product.py`, `backend/app/repositories/product_repo.py`, `backend/app/services/products/service.py`, `backend/app/api/v1/endpoints/products.py`.
- **Required Implementation**: Enforce unique `(factory_id, product_code)` (`409` on conflict), `inspection_criteria` JSONB validation, `reference_profile_status` (`not_ready|building|ready|failed`), and audit logging on profile changes.
- **Dependencies**: Phase 7 & Phase 10 (for reference images upload).
- **Expected Output**: Working paginated product endpoints and reference-image storage links.
- **Acceptance Criteria**: Duplicate `product_code` within factory returns `409`; invalid UUID returns `400`/`422`; reference image upload updates `product_reference_images`.
- **Testing Requirements**: Unit tests for uniqueness & validation; integration tests for create/list/detail/patch/reference-images.
- **Current Status**: `VERIFIED` (2026-12-18) — `schemas/product.py`, `repositories/product_repo.py`, `services/products/service.py`, `api/v1/endpoints/products.py` implemented (`GET/POST/PATCH/DELETE`, `POST /reference-images` with `images` field & rollback cleanup); verified in `test_api_end_to_end.py` (Dev 2 `REF-01` approval stays `PENDING_APPROVAL`).

---

### Phase 9 — Batch Management
- **Objective**: Implement production batch endpoints (`GET /api/v1/batches`, `POST /api/v1/batches`) with product, date, and status filters.
- **Required Files**: `backend/app/schemas/batch.py`, `backend/app/repositories/batch_repo.py`, `backend/app/services/batches/service.py`, `backend/app/api/v1/endpoints/batches.py`.
- **Required Implementation**: Validate linked `product_id` (and optional `production_line_id`), enforce unique `batch_code` within factory (`409` on conflict), support paginated filtering.
- **Dependencies**: Phase 8.
- **Expected Output**: Working batch create and list APIs.
- **Acceptance Criteria**: Cannot create batch for nonexistent `product_id` (`404`); duplicate `batch_code` in same factory returns `409`.
- **Testing Requirements**: Unit + integration tests for batch creation, filtering, and product relationship.
- **Current Status**: `VERIFIED` (2026-12-18) — `schemas/batch.py`, `repositories/batch_repo.py`, `services/batches/service.py`, `api/v1/endpoints/batches.py` (`GET/POST /api/v1/batches` per `OQ-02`) implemented and verified in `test_api_end_to_end.py` (Dev 2 `OQ-02` approval stays `PENDING_APPROVAL`).

---

### Phase 10 — Image Upload and Storage
- **Objective**: Implement secure image validation (MIME, extension, size limit, OpenCV/Pillow image decode) and object storage service (Supabase Storage / S3-compatible + safe local dev storage adapter) with signed/authorized URLs.
- **Required Files**: `backend/app/services/storage/base.py`, `backend/app/services/storage/supabase_storage.py`, `backend/app/services/storage/local_storage.py`, `backend/app/services/inspections/upload_validator.py`.
- **Required Implementation**: Reject oversized uploads (`413`), invalid MIME/extensions/corrupted files (`400`), prevent path traversal via UUID storage keys, preserve original image without destructive resize.
- **Dependencies**: Phase 3 & 7.
- **Expected Output**: Reusable storage service returning `storage_key` and signed/authorized access URL.
- **Acceptance Criteria**: Malformed images, disguised extensions, `../` filenames, and >`MAX_UPLOAD_SIZE_MB` payloads are rejected cleanly.
- **Testing Requirements**: Security & unit tests for invalid MIME, oversized upload (`413`), corrupted image bytes (`400`), and path traversal attempts.
- **Current Status**: `IMPLEMENTED` (2026-12-18) — `upload_validator.py`, `StorageDep`, `reset_storage_backend()`, and signed route `GET /api/v1/storage/{storage_key:path}` implemented and verified locally (`test_storage_and_upload.py` + `test_security_and_storage_api.py`); live cloud Supabase Storage remains `BLOCKED` pending real credentials.

---

### Phase 11 — Inspection Workflow
- **Objective**: Implement `POST /api/v1/inspections` (`multipart/form-data`, `202 Accepted` with `inspection_id`, `status`, `status_url`), `GET /api/v1/inspections` (paginated history + filters), and `GET /api/v1/inspections/{inspection_id}` (full detail), plus background worker execution.
- **Required Files**: `backend/app/schemas/inspection.py`, `backend/app/repositories/inspection_repo.py`, `backend/app/services/inspections/service.py`, `backend/app/workers/inspection_worker.py`, `backend/app/api/v1/endpoints/inspections.py`.
- **Required Implementation**: Transactional creation (`queued` → `processing` → `completed` | `failed`); accept optional `batch_id`, `serial_number`, `barcode_value`, `production_line_id`, `camera_id`, `captured_at`, `source`, `operator_note`; support all history filters (date, product, batch, line, decision, defect, review state).
- **Dependencies**: Phase 8, 9, 10.
- **Expected Output**: End-to-end async inspection submission, polling status, and filtered history endpoints.
- **Acceptance Criteria**: `POST` returns `202` matching `API_CONTRACT.md`; polling transitions reliably; errors mark inspection `failed` without hanging.
- **Testing Requirements**: Integration tests for upload → 202 → poll → completed result → history filters.
- **Current Status**: `VERIFIED` (2026-12-18) — `POST /api/v1/inspections` (`202 Accepted`), background `process_inspection_job`, `GET /api/v1/inspections`, and `GET /api/v1/inspections/{id}` implemented & verified (`ip_camera` error guard, real `unavailable` AI flow, dual-model test-double flow).

---

### Phase 12 — AI Integration Orchestrator
- **Objective**: Build the backend AI integration orchestrator and preprocessing adapter connecting `backend/` cleanly to `ai-model/` modules (coordinated by Developer 1 — Shoaib Pathan) without fabricating outputs.
- **Required Files**: `backend/app/integrations/ai_model/contracts.py`, `backend/app/integrations/ai_model/preprocessing.py`, `backend/app/integrations/ai_model/orchestrator.py`.
- **Required Implementation**: Validate image decode/EXIF orientation, invoke available model adapters, handle single-model unavailability gracefully (keep `null` for missing scores, emit structured `warnings`), persist `model_runs` per model with `duration_ms` and `parameters`.
- **Dependencies**: Phase 11; `ai-model/` interface contract & later technical verification (`API_INTEGRATION.md`).
- **Expected Output**: Modular orchestrator isolating model execution from API/DB layers.
- **Acceptance Criteria**: Missing model yields explicit unavailable status/warning rather than fake `0` confidence; `confidence` and `anomaly_score` remain distinct.
- **Testing Requirements**: Unit/ML adapter tests with mocked model failures and partial availability.
- **Current Status**: `IMPLEMENTED` (2026-12-18) — Contracts, EXIF/RGB preprocessing, threadpool timeout/crash isolation, and `model_summary` implemented & tested (`test_ai_orchestrator.py`); live `ai-model/` connection `BLOCKED` externally.

---

### Phase 13 — Known Defect Detection Integration (YOLO)
- **Objective**: Integrate the YOLO known-defect detector adapter returning class label, `confidence`, normalized `0..1` `bbox`, and `model_version` with class-specific thresholds *(actual model behavior requires later technical verification)*.
- **Required Files**: `backend/app/integrations/ai_model/known_defects.py`.
- **Required Implementation**: Map YOLO outputs to `Defect` records with `source="known_model"`, `anomaly_score=null`, normalized `{x, y, width, height}` bbox, and `model_runs` entry.
- **Dependencies**: Phase 12; trained/configured YOLO inference module in `ai-model/` & technical verification.
- **Expected Output**: Working known-defect detection path when YOLO model artifact is available.
- **Acceptance Criteria**: Output conforms to `API_CONTRACT.md`; generic COCO fallback is not falsely labeled as industrial defect detection.
- **Testing Requirements**: ML/integration tests verifying artifact load, input/output shapes, bbox bounds `0..1`, and failure handling.
- **Current Status**: `BLOCKED` (2026-12-18) — `FileSystemYOLOAdapter` & `[0,1]` normalization implemented (`unavailable` when weights/runtime missing); real `ai-model/weights/best.pt` & `ultralytics` missing.

---

### Phase 14 — Unknown Anomaly Integration (Anomalib / PatchCore)
- **Objective**: Integrate the PatchCore unknown-anomaly pipeline, product-specific memory-bank build trigger/status (`not_ready|building|ready|failed`), anomaly score, heatmap artifact storage, and `"Unknown anomaly"` defect output *(actual model behavior requires later technical verification)*.
- **Required Files**: `backend/app/integrations/ai_model/anomaly.py`, `backend/app/services/products/reference_profile_service.py`.
- **Required Implementation**: Store heatmap in object storage (`heatmap_storage_key`), emit `source="anomaly_model"`, `defect_type="Unknown anomaly"`, `confidence=null`, `anomaly_score=<float>`, normalized `bbox` from heatmap threshold.
- **Dependencies**: Phase 8, 12; PatchCore inference/memory-bank module in `ai-model/` & technical verification.
- **Expected Output**: Working unknown-anomaly path and product reference-profile status tracking.
- **Acceptance Criteria**: Never auto-names unknown anomalies as specific defect classes; exposes `reference_profile_status` accurately.
- **Testing Requirements**: Unit/ML tests for anomaly threshold behavior, `"Unknown anomaly"` labeling, and `not_ready` product handling.
- **Current Status**: `BLOCKED` (2026-12-18) — `FileSystemPatchCoreAdapter`, heatmap upload, and `"Unknown anomaly"` contract implemented (`unavailable` without ready profile/artifacts); real `ai-model/` PatchCore pipeline missing.

---

### Phase 15 — Severity and Damage Measurement Integration
- **Objective**: Implement pixel area, relative area ratio, optional calibrated `mm2` measurement, and rule-driven 4-tier severity assignment (`low`, `medium`, `high`, `critical`).
- **Required Files**: `backend/app/services/inspections/measurement.py`, `backend/app/services/inspections/severity.py`.
- **Required Implementation**: Compute `affected_area_px` (mask preferred, bbox flagged as upper bound), `affected_area_ratio = affected_pixels / total_valid_product_pixels`, `affected_area_mm2 = null` unless calibration metadata is valid (emit warning `"Physical area unavailable: camera calibration missing"`). Assign rule-driven severity.
- **Dependencies**: Phase 12–14.
- **Expected Output**: Deterministic severity and measurement service with rule version & method persistence.
- **Acceptance Criteria**: `affected_area_mm2` is strictly `null` without calibration; critical defect class can trigger `critical` regardless of small area.
- **Testing Requirements**: Unit tests for calibration present vs missing, mask vs bbox flagging, and severity thresholds.
- **Current Status**: `VERIFIED` (2026-12-18) — `measurement.py` & `severity.py` implemented and verified (strict `mm²=null` without calibration).

---

### Phase 16 — Quality Scoring and Decision Engine + Settings API
- **Objective**: Implement deterministic `quality_score` (`0–100`) and `PASS` / `FAIL` / `MANUAL_REVIEW` engine, plus `GET /api/v1/settings/quality-rules` and `PATCH /api/v1/settings/quality-rules` with rule versioning and audit history.
- **Required Files**: `backend/app/services/quality_rules/engine.py`, `backend/app/services/quality_rules/service.py`, `backend/app/schemas/quality_rules.py`, `backend/app/api/v1/endpoints/settings.py`.
- **Required Implementation**: `score = max(0, 100 - sum(penalties))` with per-defect caps and overlap deduplication; policy checking critical defects → thresholds → uncertainty/unknown anomaly/missing evidence; snapshot `quality_rule_version` on every inspection; emit optional `score_breakdown`.
- **Dependencies**: Phase 5, 15.
- **Expected Output**: Explainable scoring engine and authorized settings endpoints.
- **Acceptance Criteria**: Critical defect forces `FAIL`; unresolved anomaly / borderline score forces `MANUAL_REVIEW`; updating rules creates a new version without rewriting old inspections.
- **Testing Requirements**: Unit tests for zero defects, overlapping defects, penalty caps, critical override, `MANUAL_REVIEW` triggers, and rule versioning.
- **Current Status**: `VERIFIED` (2026-12-18) — `engine.py`, `service.py`, `settings.py` (`GET/PATCH /api/v1/settings/quality-rules`) verified (`v1->v2` versioning + full boundary unit suite).

---

### Phase 17 — Human-in-the-Loop Review Workflow
- **Objective**: Implement `POST /api/v1/inspections/{inspection_id}/review` supporting `confirm_defect`, `false_positive`, `correct_defect_type`, `change_severity`, and `accept_with_reason`, preserving immutable AI outputs and populating `feedback_dataset_items`.
- **Required Files**: `backend/app/schemas/review.py`, `backend/app/services/review/service.py`, `backend/app/api/v1/endpoints/reviews.py`.
- **Required Implementation**: Permission & reason validation, append `inspection_reviews` audit record, update inspection `review_state` (`confirmed|rejected|corrected`), append `feedback_dataset_items` (`included_in_training=false`), never auto-retrain on review.
- **Dependencies**: Phase 11 & 16.
- **Expected Output**: Auditable review endpoint and curated feedback queue records.
- **Acceptance Criteria**: Original `defects` and `model_runs` remain intact; missing required reason returns `400`/`422`; audit trail persists reviewer, timestamp, previous and corrected values.
- **Testing Requirements**: Integration + unit tests for all 5 review actions and immutability of raw AI detections.
- **Current Status**: `VERIFIED` (2026-12-18) — `POST /review` (5 actions) & `GET /reviews` audit trail implemented and verified with immutable raw AI rows and `FeedbackDatasetItem` creation.

---

### Phase 18 — Root Cause Analysis
- **Objective**: Implement `GET /api/v1/inspections/{inspection_id}/root-cause` joining inspection, product, batch, production line, machine, and sensor readings to rank `possible contributing factors` or return `insufficient_data`.
- **Required Files**: `backend/app/schemas/root_cause.py`, `backend/app/services/root_cause/service.py`, `backend/app/api/v1/endpoints/root_cause.py`.
- **Required Implementation**: Descriptive association & statistical/rule ranking comparing affected vs baseline batches/machines/windows; return `factor_type`, `factor_id/name`, `observed_value`, `baseline_value`, `time_window`, `supporting_inspection_count`, `data_coverage`, `confidence_or_strength`, `explanation`, `recommended_check`. Never synthesize missing sensor readings or claim proven causation.
- **Dependencies**: Phase 5, 9, 11.
- **Expected Output**: Honest root-cause association API with explicit `insufficient_data` fallback.
- **Acceptance Criteria**: Absent machine/sensor data returns `status="insufficient_data"` detailing missing data; output wording uses `"possible contributing factor"`.
- **Testing Requirements**: Unit + integration tests for both sufficient joined data and `insufficient_data` cases.
- **Current Status**: `VERIFIED` (2026-12-18) — `GET /inspections/{id}/root-cause` verified on both empty `insufficient_data` and telemetry-backed `"possible contributing factor"` cases.

---

### Phase 19 — Predictive Quality Intelligence
- **Objective**: Implement `GET /api/v1/analytics/predictive-quality` using historical batch/line/time-window features, rolling baselines first (Scikit-learn/XGBoost only with time-aware splits and sufficient data), or returning `insufficient_data`.
- **Required Files**: `backend/app/schemas/prediction.py`, `backend/app/services/prediction/service.py`, `backend/app/api/v1/endpoints/analytics.py`.
- **Required Implementation**: Return `forecast_window`, `risk_level`, `predicted_defect_rate`/risk score, `uncertainty`, `training_data_range`, `sample_count`, `model_version`, `generated_at`, `warnings`; return `status="insufficient_data"` when history is too sparse or gapped.
- **Dependencies**: Phase 9, 11.
- **Expected Output**: Honest predictive risk endpoint compared against naive rolling baseline.
- **Acceptance Criteria**: Sparse history returns `insufficient_data`; time-aware splits prevent future-data leakage; never triggers automated machine/line stops.
- **Testing Requirements**: Unit tests for `insufficient_data` thresholds, time-split leakage guard, and response fields.
- **Current Status**: `VERIFIED` (2026-12-18) — `GET /analytics/predictive-quality` verified on sparse `insufficient_data` and multi-day chronological split series.

---

### Phase 20 — Analytics and Dashboard Overview
- **Objective**: Implement `GET /api/v1/dashboard/overview` and `GET /api/v1/analytics/defects` with factory-scoped SQL aggregations and date/product/batch/line filters.
- **Required Files**: `backend/app/schemas/analytics.py`, `backend/app/services/analytics/service.py`, `backend/app/api/v1/endpoints/dashboard.py`, `backend/app/api/v1/endpoints/analytics.py`.
- **Required Implementation**: KPI summary (total, pass/fail/manual-review counts & rates, defect rate, avg quality score), recent inspections, defect distribution, batch/line trends, severity breakdown, active line/camera summaries.
- **Dependencies**: Phase 5, 11, 16.
- **Expected Output**: Fast aggregated endpoints powering Dashboard and Analytics screens.
- **Acceptance Criteria**: Empty DB returns clean zeroed KPIs without division-by-zero errors; queries use indexed columns and factory scoping.
- **Testing Requirements**: Integration tests with empty DB and seeded multi-batch inspections.
- **Current Status**: `VERIFIED` (2026-12-18) — `GET /dashboard/overview` & `GET /analytics/defects` verified on empty and seeded DB states.

---

### Phase 21 — PDF Reports (ReportLab)
- **Objective**: Implement `POST /api/v1/reports` and `GET /api/v1/reports/{report_id}` generating audit-ready PDF reports via ReportLab, stored in object storage with audit logging.
- **Required Files**: `backend/app/schemas/report.py`, `backend/app/services/reports/pdf_builder.py`, `backend/app/services/reports/service.py`, `backend/app/workers/report_worker.py`, `backend/app/api/v1/endpoints/reports.py`.
- **Required Implementation**: Generate PDF containing inspection/batch summary, product metadata, quality score, decision, rule version, defect breakdown, warnings, and image/heatmap references; update `reports` row (`queued|processing|completed|failed`, `storage_key`, `error_message`); return signed/authorized download URL.
- **Dependencies**: Phase 10, 11, 16.
- **Expected Output**: Downloadable valid PDF files generated by ReportLab.
- **Acceptance Criteria**: `POST` creates report job; `GET` returns status and working download URL; generated file starts with `%PDF-` magic header and opens cleanly.
- **Testing Requirements**: Integration test generating report and verifying non-empty valid PDF bytes and 404 for unknown `report_id`.
- **Current Status**: `VERIFIED` (2026-12-18) — ReportLab PDF builder, async `report_worker`, `POST /reports` (`202`), `GET /reports/{id}`, and signed `%PDF-` retrieval verified.

---

### Phase 22 — Security Hardening (Auth, RBAC, Scoping, Rate Limiting)
- **Objective**: Implement role-based authorization (`admin`, `supervisor`, `operator`, `inspector`), `factory_id` query scoping across all endpoints, rate limiting on inference/report routes, and optional read-only AI Copilot guardrails if built.
- **Required Files**: `backend/app/core/security.py`, `backend/app/api/deps.py`, optional `backend/app/services/copilot/service.py`.
- **Required Implementation**: Enforce role checks on `PATCH /settings/quality-rules`, product profile edits, and reviews; enforce `factory_id` isolation in every repository query; verify no secret/path leakage; document clearly if hackathon demo mode uses controlled mock login.
- **Dependencies**: Phase 7–21.
- **Expected Output**: Verified RBAC, tenant isolation, and upload/endpoint protections.
- **Acceptance Criteria**: Unauthorized/wrong-role/cross-factory requests receive `401`/`403`/`404` as specified.
- **Testing Requirements**: Security test suite (unauthorized access, cross-factory isolation, restricted settings changes, malformed UUID, path traversal).
- **Current Status**: `VERIFIED` (2026-12-18) — `CurrentContext` (`demo` + `jwt`), RBAC, cross-factory `404` isolation, rate limiting (`429`), signed storage security (`400`/`403`), and path-redaction verified.

---

### Phase 23 — Automated Testing Suite
- **Objective**: Complete comprehensive unit, integration, ML adapter, and security tests plus OpenAPI contract fixture checks.
- **Required Files**: `backend/tests/unit/*`, `backend/tests/integration/*`, `backend/tests/ml/*`, `backend/tests/conftest.py` (coordinated with `tests/backend-tests/`).
- **Required Implementation**: Cover every item in PDF 2 Section 13 (unit, integration, ML, security) and commit example request/response fixtures matching `API_CONTRACT.md`.
- **Dependencies**: Phases 8–22.
- **Expected Output**: Passing `pytest` run across all test categories with zero skipped critical assertions.
- **Acceptance Criteria**: 100% pass on unit, integration, ML adapter, and security suites against clean migrated test DB.
- **Testing Requirements**: Full `pytest` execution output logged in `BACKEND_PROGRESS.md` and `docs/13_TESTING.md`.
- **Current Status**: `VERIFIED` (2026-12-18) — **`60 passed, 0 failed, 0 skipped`** across unit, ML adapter, security/storage, migration, and E2E PostgreSQL tests.

---

### Phase 24 — Integration Verification (Frontend + AI/ML + Backend)
- **Objective**: Verify end-to-end integration with Developer 2's Frontend (`frontend/`, real API base URL, no mocks) and the `ai-model/` inference modules (coordinated by Developer 1 — Shoaib Pathan), plus OpenAPI schema export and technical verification of model behavior.
- **Required Files**: Exported OpenAPI artifact / contract fixtures, integration verification notes in `docs/13_TESTING.md` & `BACKEND_PROGRESS.md`.
- **Required Implementation**: Execute Definition of Done journey: Frontend creates product → uploads image → receives `202` `inspection_id` → polls completed result → views defects/score/decision → submits review → views inspection in history → generates PDF report.
- **Dependencies**: Phase 23; Developer 1 & Developer 2 readiness.
- **Expected Output**: Verified end-to-end integration test log and zero contract drift.
- **Acceptance Criteria**: All Definition of Done steps in PDF 1 & PDF 2 pass against real backend and PostgreSQL.
- **Testing Requirements**: Live E2E verification + contract tests against OpenAPI schema.
- **Current Status**: `BLOCKED` (2026-12-18) — `backend/openapi.json` (`17` paths, `82` schemas) exported and live Uvicorn verified; live cross-module E2E blocked until `frontend/` and `ai-model/` exist.

---

### Phase 25 — Final Backend Readiness & Handoff
- **Objective**: Finalize environment variable list, setup/migration/seed commands, model artifact & storage docs, OpenAPI URL, test results summary, and honest known-limitations statement.
- **Required Files**: `backend/README.md`, `docs/backend/BACKEND_PROGRESS.md`, `PROJECT_STATUS.md`, `CHANGELOG.md`, `docs/14_KNOWN_ISSUES.md`, `docs/16_DEPLOYMENT.md`.
- **Required Implementation**: Audit all documentation for honesty (do not claim live RTSP, physical mm, retraining, or predictive accuracy unless tested and verified).
- **Dependencies**: Phase 24.
- **Expected Output**: Production-clean hackathon handoff package.
- **Acceptance Criteria**: Fresh developer can clone, configure `.env`, run Alembic migrations, seed data, run `pytest`, and start FastAPI cleanly.
- **Testing Requirements**: Clean-start smoke test of setup, migrate, seed, server health, and `pytest`.
- **Current Status**: `VERIFIED` (2026-12-18) — `API_INTEGRATION.md`, OpenAPI export, `.env.example`, migration `0002`, test suite, and honest limitation notes complete.
