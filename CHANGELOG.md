# CHANGELOG.md

All notable changes to the **AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System (PS25)** are recorded in this file chronologically.

---

## [0.1.0] — 2026-12-18

### Added — Project Structure & Documentation Setup
- **Responsible**: Architecture & Project Setup Initialization (for 3-Developer Team: Developer 1 AI/ML, Developer 2 Backend/DB, Developer 3 Frontend).
- **Files Created**:
  - Root files: `AGENTS.md`, `README.md`, `PROJECT_STATUS.md`, `NEXT_TASKS.md`, `CHANGELOG.md`, `.gitignore`, `.env.example`.
  - Core docs: `docs/01_PROBLEM_STATEMENT.md` through `docs/17_FINAL_DEMO.md`.
  - AI/ML docs (`Developer 1`): `docs/ai-ml/AI_ML_PLAN.md`, `docs/ai-ml/DATASET_RESEARCH.md`, `docs/ai-ml/MODEL_PROGRESS.md`.
  - Backend docs (`Developer 2`): `docs/backend/BACKEND_PLAN.md`, `docs/backend/BACKEND_PROGRESS.md`, `docs/backend/API_INTEGRATION.md`.
  - Frontend docs (`Developer 3`): `docs/frontend/FRONTEND_PLAN.md`, `docs/frontend/FRONTEND_PROGRESS.md`, `docs/frontend/UI_COMPONENTS.md`.
  - Module directories & placeholders: `ai-model/README.md`, `backend/README.md`, `frontend/README.md`, `tests/README.md`, `datasets/README.md`, `reports/README.md`, and `.gitkeep` files in empty test/asset subdirectories.
- **Notes**: Documentation-only foundation. Tech stack choices, DB schemas, and API contracts are marked `PROPOSED` until finalized by the 3 developers.

---

## [0.2.0] — 2026-12-18

### Added & Updated — Backend Specification Analysis & Repository Preparation (Phase 1)
- **Responsible**: Developer 2 (Backend Developer Agent)
- **Specification Sources**: `Updated_Backend_Developer_Specification.pdf`, `Updated_Frontend_Developer_Specification.pdf` (`Shared Contract v1.0`).
- **Files Created**:
  - `docs/shared/API_CONTRACT.md` — Authoritative `/api/v1` contract, envelopes, enums, schemas, legacy conflict log, and 9 Open Questions.
  - `docs/backend/BACKEND_ARCHITECTURE.md` — FastAPI + PostgreSQL (16 UUID tables) + AI integration + storage + review/decision architecture with Mermaid diagrams.
  - `docs/backend/BACKEND_TASKS.md` — Prioritized MVP, integration, stretch, and future backend task checklist.
  - `backend/AGENTS.md` — Permanent backend agent instruction manual and continuous progress-tracking protocol.
  - `backend/.env.example` — Backend-specific environment configuration template (PostgreSQL, storage, CORS, auth, AI paths, rules, rate limits).
  - `backend/app/README.md`, `backend/migrations/.gitkeep`, `backend/storage/.gitkeep`, `backend/tests/.gitkeep` — Prepared backend folder structure without premature empty code stubs.
- **Files Modified**:
  - `backend/README.md` — Updated for FastAPI, PostgreSQL, Alembic, ReportLab, YOLO + PatchCore integration, and folder ownership map.
  - `docs/backend/BACKEND_PLAN.md` — Expanded into the complete 25-phase backend implementation roadmap.
  - `docs/backend/BACKEND_PROGRESS.md` — Replaced milestone stub with strict 25-phase progress tracker (`0.0%` code implementation; Phase 1 `VERIFIED`).
  - `docs/backend/API_INTEGRATION.md` — Aligned Frontend ↔ Backend (`/api/v1`) and Backend ↔ AI/ML (`ai-model/`) integration contracts.
  - `PROJECT_STATUS.md`, `NEXT_TASKS.md`, `AGENTS.md` — Updated backend status, conflict blockers, and shared contract references.
- **Notes**: Preparation and documentation stage only; no application dependencies installed and no backend, frontend, or AI/ML source code implemented.

---

## [0.3.0] — 2026-12-18

### Added — Backend Core Foundation (`BE-02` through `BE-07`)
- **Responsible**: Developer 2 (Backend Developer Agent)
- **Files Created**:
  - Configuration & Logging (`BE-03`): `backend/requirements.txt`, `backend/app/__init__.py`, `backend/app/core/__init__.py`, `backend/app/core/config.py`, `backend/app/core/logging.py`.
  - Database Layer (`BE-04`): `backend/app/db/__init__.py`, `backend/app/db/base.py`, `backend/app/db/session.py`.
  - 16 PostgreSQL UUID Models & Enums (`BE-05`): `backend/app/models/__init__.py`, `backend/app/models/enums.py`, `backend/app/models/factory.py`, `backend/app/models/product.py`, `backend/app/models/line_machine.py`, `backend/app/models/batch.py`, `backend/app/models/inspection.py`, `backend/app/models/quality_rule.py`, `backend/app/models/review.py`, `backend/app/models/report.py`.
  - Alembic & Seed (`BE-06`): `backend/alembic.ini`, `backend/migrations/env.py`, `backend/migrations/script.py.mako`, `backend/migrations/versions/0001_initial_schema.py`, `backend/app/db/seed.py`.
  - FastAPI Core (`BE-07`): `backend/app/main.py`, `backend/app/api/__init__.py`, `backend/app/api/deps.py`, `backend/app/api/v1/__init__.py`, `backend/app/api/v1/router.py`, `backend/app/core/exceptions.py`, `backend/app/schemas/__init__.py`, `backend/app/schemas/common.py`.
  - Tests: `backend/pytest.ini`, `backend/tests/conftest.py`, `backend/tests/unit/test_config_and_logging.py`, `backend/tests/unit/test_database_and_models.py`, `backend/tests/integration/test_alembic_and_fastapi_core.py`.
  - Pre-existing helper modules audited (untouched): `backend/app/services/storage/*`, `backend/app/services/inspections/upload_validator.py`, `backend/tests/unit/test_storage_and_upload.py` (`BE-10` partial; 17 unit/security tests).
- **Files Modified**: `docs/shared/API_CONTRACT.md` (`BE-02` audit), `backend/.env.example`, `backend/README.md`, `backend/app/README.md`, `docs/backend/BACKEND_PROGRESS.md`, `docs/backend/BACKEND_TASKS.md`, `docs/backend/BACKEND_PLAN.md`, `docs/backend/API_INTEGRATION.md`, `PROJECT_STATUS.md`, `NEXT_TASKS.md`.
- **Audit & Hardening (`BE-02`–`BE-07`)**:
  - Config validates PostgreSQL-only URLs (rejects SQLite and unsupported driver schemes), model/threshold/copilot settings, and relative paths; `.env.example` verified loadable.
  - Logging redacts PostgreSQL URLs and secret key/value patterns; FastAPI `/health` reports DB/model readiness without exposing filesystem paths; `X-Request-ID` input sanitized; pagination metadata helper added.
  - DB layer adds transactional `session_scope`; seed script flushes rows in FK dependency order and rolls back on flush/commit failure.
  - Alembic offline DDL verified (16 application tables + `alembic_version`; 16 drops on downgrade) and column parity with SQLAlchemy metadata checked.
- **Verification**: `python -m pytest -q -rs -p no:cacheprovider` -> `44 passed, 1 skipped` (live `@pytest.mark.postgres` test skipped/`BLOCKED` as no PostgreSQL instance is running on `127.0.0.1:5432`); `python -m compileall -q app tests migrations` -> OK; `python -m pip install --dry-run -r requirements.txt` -> exit 0; live `uvicorn app.main:app` startup + `GET /health` returned `HTTP 200` with `request_id`, `database.status = "unavailable"`, `models.status = "not_ready"`, and no path leakage.

---

## [0.3.1] — 2026-12-18

### Added & Audited — `BE-08`–`BE-10` Preparation & Open Questions Decision Record (`BE-02`)
- **Responsible**: Developer 2 (Backend Developer Agent)
- **Files Created**:
  - `docs/shared/OPEN_QUESTIONS_DECISIONS.md` — Verbatim extraction of `OQ-01`..`OQ-08`, PDF-resolvability vs team-approval analysis, recommended decisions (`PROPOSED` pending sign-off) with backend & frontend impacts, `BE-10` upload/storage helper audit (endpoint wiring + live Supabase gaps), and `BE-08`/`BE-09` dependency/independence assessment.
- **Files Modified**: `docs/backend/BACKEND_PROGRESS.md`, `docs/backend/BACKEND_TASKS.md`, `docs/backend/BACKEND_PLAN.md`, `docs/backend/API_INTEGRATION.md`, `PROJECT_STATUS.md`, `NEXT_TASKS.md`, `CHANGELOG.md`.
- **Verification**: Verified all `BE-10` helper modules (`services/storage/*`, `services/inspections/upload_validator.py`) via source inspection and synchronous backend test suite (`python -m pytest -k "not test_read_and_validate_upload_file_streams_and_rejects_oversized and not test_fastapi_health_ok_and_degraded_and_openapi and not test_health_reports_model_readiness_without_exposing_paths and not test_request_id_header_is_sanitized_or_generated and not test_api_v1_router_and_standard_error_envelopes" -v -rs -p no:cacheprovider` -> `39 passed, 1 skipped (BLOCKED on PostgreSQL), 5 deselected`; the 5 `asyncio`/`TestClient` tests block in sandbox on Windows loopback socketpair creation and remain as logged in `[0.3.0]`). No application source files (`backend/app/`, `frontend/`, `ai-model/`) or `API_CONTRACT.md` modified.

---

## [0.3.2] — 2026-12-18

### Updated — Contract Alignment (`v1.1-PROPOSED`) & `BE-08` Readiness Preparation (`BE-02`)
- **Responsible**: Developer 2 (Backend Developer Agent)
- **Files Modified**:
  - `docs/shared/API_CONTRACT.md` — Preserved confirmed `v1.0` requirements and added clearly tagged `[PROPOSED — PENDING_APPROVAL]` subsections (`5.6`–`5.13`) covering `OQ-01`–`OQ-08`, `/reference-images` multipart field `images`, `GET /api/v1/storage/{storage_key:path}` local signed-storage endpoint, Section 7 approval statuses (`PENDING_APPROVAL`), and Section 8 deferred scope & contract revision log.
  - `docs/shared/OPEN_QUESTIONS_DECISIONS.md` — Finalized proposed MVP decisions, rationale, affected backend modules, frontend & AI/ML impacts, 4-bucket decision readiness breakdown, `BE-10` storage/upload alignment notes, and 10-point `BE-08` readiness audit (all pending approvals retained as `PENDING_APPROVAL`).
  - `docs/backend/BACKEND_PROGRESS.md`, `docs/backend/BACKEND_TASKS.md`, `docs/backend/BACKEND_PLAN.md`, `docs/backend/API_INTEGRATION.md`, `PROJECT_STATUS.md`, `NEXT_TASKS.md` — Logged contract alignment and `BE-08` readiness preparation (`BE-08` and `BE-09` remain `NOT_STARTED`).
- **Verification**: Documentation cross-reference and git boundary check confirming only permitted Markdown docs were edited; zero changes to `backend/app/`, `backend/migrations/`, `backend/tests/`, `frontend/`, or `ai-model/`.

---

## [0.3.3] — 2026-12-18

### Inspected — PostgreSQL Environment & `BLK-005` Readiness Check
- **Responsible**: Developer 2 (Backend Developer Agent)
- **Files Modified**: `docs/backend/BACKEND_PROGRESS.md`, `docs/backend/BACKEND_TASKS.md`, `PROJECT_STATUS.md`, `NEXT_TASKS.md`, `CHANGELOG.md`.
- **Environment Findings**:
  - Host OS: `Microsoft Windows 11 Home Single Language` (`10.0.26300`, Build `26300`, `64-bit`); Python `3.11.9` (`sqlalchemy=2.0.41`, `alembic=1.19.1`, `psycopg2=2.9.12`).
  - PostgreSQL is **not installed**: no PostgreSQL Windows services found, no installation directory (`C:\Program Files\PostgreSQL`, etc.) or registry entries present, `psql` and `pg_isready` absent on PATH (`winget.exe` present), port `5432` has no listener (`TCP 127.0.0.1:5432=CLOSED`), and `backend/.env` does not exist yet (only `backend/.env.example`).
- **Verification**:
  - `check_database_connectivity()` -> `(False, 'OperationalError')`; `python -m alembic current` (probe test URL) -> `OperationalError` (exit `1`).
  - `pytest tests/unit/test_database_and_models.py tests/unit/test_config_and_logging.py` -> `21 passed`.
  - `pytest tests/integration/test_alembic_and_fastapi_core.py -k "test_alembic_offline_upgrade_and_downgrade_sql or test_live_postgres_migration_downgrade_and_idempotent_seed or test_pagination_defaults_and_metadata"` -> `2 passed, 1 skipped` (`BLOCKED: PostgreSQL test server unavailable (OperationalError)`), `4 deselected`.
- **Status**: `BLK-005` remains `OPEN` / `BLOCKED` pending user approval to install PostgreSQL and supply local dev credentials; `BE-08` and `BE-09` remain `NOT_STARTED`.

---

## [0.3.4] — 2026-12-18

### Verified — PostgreSQL 16 Installation, Environment Setup & Live DB Verification (`BLK-005` Resolved)
- **Responsible**: Developer 2 (Backend Developer Agent) with user local credential setup
- **Files Modified**: `docs/backend/BACKEND_PROGRESS.md`, `docs/backend/BACKEND_TASKS.md`, `PROJECT_STATUS.md`, `NEXT_TASKS.md`, `CHANGELOG.md`. (Gitignored `backend/.env` created locally by user; never committed.)
- **Environment & Database Setup**:
  - Verified WinGet package `PostgreSQL.PostgreSQL.16` (`16.16-4`) installed at `C:\Program Files\PostgreSQL\16`; Windows service `postgresql-x64-16` `Running` (`Automatic`); `pg_isready -h 127.0.0.1 -p 5432` -> `accepting connections` (`exit=0`).
  - User created missing local databases `manufacturing_inspection` (dev) and `manufacturing_inspection_test` (test) and generated gitignored `backend/.env` (`git check-ignore -v backend/.env` -> `.gitignore:2:.env`).
- **Verification**:
  - SQLAlchemy: `create_postgres_engine()` + `check_database_connectivity()` -> `(True, None)` on both `manufacturing_inspection` and `manufacturing_inspection_test` (`server_version=16.16`).
  - Alembic: confirmed `manufacturing_inspection` had `0` tables, ran `python -m alembic upgrade head` (`0001_initial_schema`), verified `alembic current` -> `0001_initial_schema (head)` and `17` tables (`16` domain tables + `alembic_version`; dev DB unseeded `products_count=0`).
  - Pytest: `python -m pytest -v -rs -p no:cacheprovider` (with `backend/.env` loaded into `TEST_DATABASE_URL` targeting `manufacturing_inspection_test`) -> **`45 passed, 0 failed, 0 skipped`** (including `test_live_postgres_migration_downgrade_and_idempotent_seed`).
- **Status**: `BLK-005` **RESOLVED**; `BE-04` and `BE-06` promoted to `VERIFIED`; `BE-08` and `BE-09` remain `NOT_STARTED` pending `BLK-003` team approvals.

---

## [0.3.5] — 2026-12-18

### Corrected — Two-Developer Team Structure & Approval Workflow Alignment
- **Responsible**: Developer 1 — Shoaib Pathan (Backend Developer & AI/ML Integration Lead)
- **Team Structure Correction**: Removed the nonexistent third AI/ML developer (`Developer 3`) from all active approval workflows and progress/governance documents. Active team structure is **two developers only**:
  - **Developer 1 — Shoaib Pathan**: Backend, architecture & API decisions, DB & migrations, AI/ML integration coordination, backend testing, and final backend implementation decisions.
  - **Developer 2 — Frontend Developer**: Frontend architecture & UI, API integration, dashboard/workflows, and frontend compatibility approval.
  *(Note: Earlier changelog entries `[0.1.0]`–`[0.3.4]` above retain historical role labels as recorded at the time of each entry and are superseded by `[0.3.5]`.)*
- **Files Created**:
  - `docs/shared/TEAM_APPROVAL_DEV1.md` — Developer 1 (Shoaib Pathan) approval checklist for backend-owned & shared contracts (`OQ-01`–`OQ-08`, `STG-01`), explicitly marking `OQ-07`/`OQ-08` model implementation/behavior for later technical verification (`PENDING_APPROVAL`).
  - `docs/shared/TEAM_APPROVAL_DEV2.md` — Developer 2 (Frontend Developer) approval checklist (`REF-01` sole frontend approval + `OQ-01`–`OQ-08`/`STG-01` compatibility approval; `PENDING_APPROVAL`).
  - `docs/shared/TEAM_APPROVAL_TRACKER.md` — Unified two-developer ownership matrix and `BE-08`/`BE-09` approval gate tracker (`PENDING_APPROVAL`; no `TEAM_APPROVAL_DEV3.md` created).
- **Files Modified**: `AGENTS.md`, `backend/AGENTS.md`, `README.md`, `PROJECT_STATUS.md`, `NEXT_TASKS.md`, `CHANGELOG.md`, `docs/shared/API_CONTRACT.md` (`v1.1-PROPOSED (Rev 2)`), `docs/shared/OPEN_QUESTIONS_DECISIONS.md`, and backend/shared/role tracking docs (`docs/backend/*`, `docs/02`–`17`, `docs/ai-ml/*`, `docs/frontend/*`, `backend/README.md`, `tests/README.md`, `reports/README.md`).
- **Status**: All unapproved decisions remain `PENDING_APPROVAL`; no model outputs claimed tested; `BE-08` and `BE-09` remain `NOT_STARTED`; `frontend/` and `ai-model/` source trees untouched.

---

## [0.4.0] — 2026-12-18

### Added — Complete Remaining Backend Implementation (`BE-08`–`BE-23`, `BE-25`)
- **Responsible**: Developer 1 — Shoaib Pathan (Backend Developer & AI/ML Integration Lead)
- **Schema & Migrations (`0002_contract_alignment_columns`)**:
  - Updated `backend/app/models/inspection.py`, `review.py`, `report.py`, and added additive Alembic migration `backend/migrations/versions/0002_contract_alignment_columns.py` (`inspections.review_state`, `score_breakdown`, `error_message`; `inspection_reviews.defect_id`, `previous_defect_type`, `previous_severity`, `previous_decision`; `reports.report_type`, `inspection_id`). Applied cleanly to both `manufacturing_inspection` and `manufacturing_inspection_test` (`0002_contract_alignment_columns (head)`).
- **Security, Context & Storage Wiring (`BE-10`, `BE-22`)**:
  - `backend/app/core/security.py`, updated `backend/app/api/deps.py` (`CurrentContextDep`, `StorageDep`, `SupervisorContextDep`, `ReviewerContextDep`), `backend/app/main.py` shutdown cleanup, `backend/app/api/v1/endpoints/storage.py` (`GET /api/v1/storage/{storage_key:path}` HMAC signature + expiry + traversal protection + safe MIME + `nosniff`).
- **Products (`BE-08`), Batches (`BE-09`) & Inspections (`BE-11`)**:
  - Implemented `backend/app/repositories/{common,product_repo,batch_repo,inspection_repo,quality_rule_repo}.py`, `backend/app/schemas/{product,batch,inspection,quality_rules,review,analytics,report}.py`, `backend/app/services/{products,batches,inspections,quality_rules,review,root_cause,prediction,analytics,reports}/*`, `backend/app/workers/{inspection_worker,report_worker}.py`, and all domain routers under `backend/app/api/v1/endpoints/*` (`17` total paths exported to `backend/openapi.json`).
- **AI Orchestration (`BE-12`–`BE-14`), Scoring (`BE-15`–`BE-16`), Review (`BE-17`), Root Cause (`BE-18`), Prediction (`BE-19`), Analytics (`BE-20`) & ReportLab PDF (`BE-21`)**:
  - Implemented modular YOLO/PatchCore adapter interfaces reporting honest `"unavailable"` when weights/runtime are absent (`BE-13`/`BE-14` externally blocked on `ai-model/`), deterministic IoU deduplication & `0–100` scoring engine (`GET/PATCH /settings/quality-rules`), immutable review audit trails, sensor/cohort root cause (`insufficient_data` guard), chronological-split predictive quality (`>= 10` samples across `>= 3` days), Dashboard/Defect analytics (`OQ-05`/`OQ-06`), and async ReportLab `%PDF-` reports (`OQ-04`).
- **Tests & Docs (`BE-23`, `BE-25`)**:
  - Added unit, ML test-double, security/storage/RBAC/JWT/rate-limit, and live PostgreSQL E2E tests (`60 passed, 0 failed, 0 skipped` on `manufacturing_inspection_test`), verified live Uvicorn HTTP probe against `manufacturing_inspection`, and completed Frontend integration reference (`docs/backend/API_INTEGRATION.md`, `backend/openapi.json`).
- **Explicit Remaining External Gaps**: Real `ai-model/` weights/artifacts (`BE-13`, `BE-14`), live Supabase Storage credentials (`BE-10` cloud check), uninitialized `frontend/` live integration (`BE-24`), and formal Dev 2 approval (`TEAM_APPROVAL_DEV2.md`). `frontend/` and `ai-model/` source trees untouched.

---

## [0.5.0] — 2026-12-18

### Added — Multi-Product `ai-model/` Package, Multi-Bucket Supabase Routing & PostgreSQL `0003` Metadata
- **Responsible**: Developer 1 — Shoaib Pathan (Backend Architecture & AI/ML Integration Lead)
- **Multi-Product `ai-model/` Architecture & Pipelines**:
  - Created `ai-model/pyproject.toml`, `ai-model/requirements.txt`, `ai-model/requirements-train.txt`, `ai-model/configs/product_families.yaml` (6 initial families: `metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging` + extensibility), `ai-model/manifests/model_manifest.template.json`, and `ai-model/datasets/{yolo,patchcore}/README.md`.
  - Created `ai-model/src/ai_model/` modules: `product_profiles.py`, `taxonomy.py`, `registry.py` (SHA-256 verification, strict PatchCore product+view isolation, non-destructive rollback), `datasets/{yolo_validator,patchcore_validator}.py` (license checks, box bounds, SHA-256 + dHash leakage detection), `yolo/{hardware,onnx_runner,trainer,evaluator}.py` (hardware preflight, ONNX decoder + `yolo_annotated.jpg` overlay renderer, COCO AP50/AP50-95 evaluator), `patchcore/{memory_bank,evaluator}.py` (Anomalib + NPZ greedy coreset runtime, `patchcore_anomaly_map.png` JET renderer, validation-only calibration, PRO@0.30), `calibration.py`, `feedback.py`, and `ai-model/scripts/cloud_gpu_train.py`.
- **Multi-Bucket Storage & PostgreSQL `0003` Metadata**:
  - Added 4 private bucket config keys (`inspection-images`, `reference-images`, `inspection-evidence`, `inspection-reports`) to `backend/app/core/config.py`, `backend/.env.example`, and `backend/app/services/storage/{base,local_storage,supabase_storage,__init__}.py`, plus Windows MAX_PATH `\\?\` safe handling in `LocalStorageBackend`.
  - Added additive Alembic migration `backend/migrations/versions/0003_storage_bucket_metadata.py` (`product_reference_images`, `inspections`, `defects`, `reports` storage metadata columns preserving all 16 schema tables) and `backend/scripts/setup_supabase_buckets.py`.
- **Backend AI Registry Bridge & Feedback API**:
  - Connected `backend/app/integrations/ai_model/{contracts,registry_bridge,known_defects,anomaly,orchestrator}.py`, product-specific `quality_rules` overrides (`quality_rules/service.py`), evidence storage (`workers/inspection_worker.py`), and `GET /api/v1/feedback-dataset` (`reviews.py`, exported to `backend/openapi.json` with `18` paths & `84` schemas).
- **Documentation**: Created `ai-model/docs/*` (7 docs), `docs/SUPABASE_STORAGE_SETUP.md`, `docs/AI_BACKEND_INTEGRATION.md`, `docs/AI_MODEL_RISKS_AND_BLOCKERS.md`, `docs/AI_IMPLEMENTATION_STATUS.md`, and updated trackers.
- **Verification**:
  - `ai-model` Category A unit/pipeline suite: **`9 passed, 0 failed, 0 skipped`**.
  - Backend + PostgreSQL `16.16` suite (`manufacturing_inspection_test` at `0003 (head)`): **`62 passed, 0 failed, 0 skipped`**.
  - Real industrial model training (`yolo`, `patchcore` on real data) and live Supabase Storage cloud integration remain cleanly marked **`BLOCKED`** pending dataset downloads, GPU training env, and live `.env` credentials. `frontend/` remains completely untouched.

---

## [0.6.0] — 2026-12-18

### Added — Public-Dataset Policy (`PUBLIC_DATASETS_ONLY_DEMO`), License Audit, `YOLO26s` Alignment & 12-Step Demo Workflow
- **Responsible**: Developer 1 — Shoaib Pathan (Backend Architecture & AI/ML Integration Lead)
- **Verified Public Dataset Licensing & 6-Family Coverage**:
  - Audited 9 public industrial datasets (`2026-12-18`) covering original publisher, URL, separate image/annotation licenses, attribution, commercial/redistribution restrictions, and model training permissions in `ai-model/configs/public_datasets_registry.yaml`, `ai-model/docs/DATASET_COLLECTION_AND_ANNOTATION_PLAN.md`, and `docs/ai-ml/DATASET_RESEARCH.md` (recording critical license nuances: `DeepPCB` MIT code vs research-only image README; `AITEX` `CC BY-NC-ND 4.0`; `GC10-DET` absent repo `LICENSE`; `MVTec AD`/`MPDD`/`AutoVI` `CC BY-NC-SA 4.0`; `VisA` & `Plastic Shampoo Bottle` `CC BY 4.0`; `BTAD` `CC BY-SA 4.0` proxy).
  - Updated `ai-model/configs/product_families.yaml`, added justified pixel-mask-to-bbox converter `ai-model/src/ai_model/datasets/mask_converter.py` (rejecting weak elliptical/fragmented speckle masks), and added `ai-model/src/ai_model/datasets/public_catalog.py` (`build_six_family_coverage_report()`).
  - Updated target known-defect baseline to **`yolo26s`** (`yolo26s.pt` / NMS-free `[1, 300, 6]` ONNX) in `hardware.py`, `trainer.py`, `cloud_gpu_train.py`, and `onnx_runner.py`.
- **Reproducible Public-Dataset Demo APIs & E2E Runner**:
  - Added `backend/app/schemas/demo.py`, `backend/app/services/demo_catalog.py`, `backend/app/api/v1/endpoints/demo.py` (`GET /api/v1/product-families`, `GET /api/v1/demo/samples`, `GET /api/v1/demo/samples/{sample_id}/image`), wired in `backend/app/api/v1/router.py`, and exported `backend/openapi.json` (`21` paths, `91` schemas).
  - Added reproducible 12-step demo workflow runner `backend/scripts/run_public_demo_e2e.py` strictly separating `synthetic_demo_fixture` (`is_real_dataset=false`) and test doubles from downloaded real dataset files and trained models.
- **Verification**:
  - `ai-model/tests/test_mask_converter_and_coverage.py` + existing `ai-model` tests: **`12 passed, 0 failed, 0 skipped`**.
  - `backend/tests/integration/test_public_dataset_demo_and_coverage.py` + full PostgreSQL `16.16` backend suite: **`64 passed, 0 failed, 0 skipped`**.
  - Zero unapproved datasets downloaded (`0` local images per family); `plastic_products` explicitly flagged `PROXY_ONLY`; `frontend/` completely untouched.

---

## [0.7.0] — 2026-12-18

### Added — Approved Public Dataset Preparation, `yolo26s.pt` Verification, `WideResNet50-2` ONNX Extractor & Colab Free-GPU Suite
- **Responsible**: Developer 1 — Shoaib Pathan (Backend Architecture & AI/ML Integration Lead)
- **Approved Dataset Acquisition & Preparation (`Phase 1` & `Phase 2`)**:
  - Updated `ai-model/configs/public_datasets_registry.yaml` approving **VisA** (`CC BY 4.0`), **Plastic Shampoo Bottle** (`CC BY 4.0`, Mendeley SHA-256 `530f60bbc145c839b143542ec3793024792393067c87879d52e8f9c769f18506`), and **BTAD** (`CC BY-SA 4.0` per VT-ADL README; MIT code license; non-commercial mirror note logged) while keeping restricted datasets locked (`download_approved_by_user: false`).
  - Updated `.gitignore` to exclude raw/prepared archives and model weights (`*.tar`, `*.zip`, `*.rar`, `*.npz`, `ai-model/datasets/raw/`, `ai-model/datasets/yolo/`, `ai-model/datasets/patchcore/`, `ai-model/weights/`, `ai-model/patchcore_artifacts/`).
  - Implemented `ai-model/src/ai_model/datasets/prepare_approved.py`, `ai-model/scripts/prepare_approved_datasets.py`, and `ai-model/scripts/download_approved_datasets.py`: safe `.tar`/`.zip`/`.rar` extraction, SHA-256 & Pillow pixel-decode integrity checks, SHA-256 + dHash cross-split leakage deduplication, `ATTRIBUTION_AND_LICENSE.txt` preservation, isolated BTAD `01..03` & VisA `pcb1..4`/`capsules` PatchCore splits, justified VisA PCB mask-to-bbox YOLO26s sets, and Mendeley TXT/VOC/COCO bbox ingestion.
  - Started resumable local dataset transfers (`btad.zip`: `180,023,296` bytes / `1.14 GB`; `VisA_20220922.tar`: `152,252,416` bytes / `1.79 GB`) and confirmed `data.mendeley.com` file endpoint enforces a Cloudflare Turnstile challenge (`Cf-Mitigated: challenge`) requiring manual browser download.
- **`YOLO26s` + `WideResNet50-2` PatchCore & Google Colab Free-GPU Suite (`Phase 3`–`Phase 5`)**:
  - Downloaded & SHA-256-verified official `yolo26s.pt` (`ai-model/weights/pretrained/yolo26s.pt`, `20,422,725` bytes, SHA-256 `646f8bc3fe0a656803d95c294f7852321748cb29d13466a1af8862e2db384a1b`; `AGPL-3.0` / Enterprise license noted).
  - Added `ai-model/configs/yolo26s_train.yaml`, `evaluate_and_approve_yolo_onnx()` in `ai-model/src/ai_model/yolo/trainer.py`, `ai-model/src/ai_model/patchcore/backbone_onnx.py` (`WideResNet50-2` `IMAGENET1K_V2` `layer2+layer3` ONNX exporter & ONNX Runtime CPU extractor), validation-only calibration -> untouched `test/` evaluation (`calibrate_and_evaluate_patchcore_bank`) in `memory_bank.py`, `ai-model/scripts/colab_train_pipeline.py`, and free T4 notebook `ai-model/notebooks/YOLO26s_and_PatchCore_Colab_GPU.ipynb`.
  - Updated `backend/app/integrations/ai_model/known_defects.py` (`YOLO26s` `model_name` detection preserving fallback safety) and `anomaly.py` (`ai_model_root` resolution for `PatchCoreMemoryBankRuntime`).
- **Verification**:
  - `ai-model` Category A unit/pipeline suite (`ai-model/tests/test_approved_datasets_and_patchcore_wrn.py` + prior suite): **`15 passed, 0 failed, 0 skipped`**.
  - Backend + PostgreSQL `16.16` suite (`backend/tests/integration/test_approved_model_registry_integration.py` + prior suite): **`65 passed, 0 failed, 0 skipped`**.
  - `frontend/` untouched and development DB `manufacturing_inspection` preserved (`dev_tables=17`, `dev_products=0`, `dev_inspections=0`).

---

## [1.4.0] — 2026-12-19

### Added & Verified — Local-First CPU ML Runtime, Auth/Models/Datasets/Admin APIs & Supabase Migration Plan
- **Responsible**: Developer 1 — Shoaib Pathan (Backend, Database & ML Integration)
- **ML Runtime & ONNX Exports**:
  - Installed CPU-only `torch==2.16.0+cpu`, `torchvision==0.29.2+cpu`, `ultralytics==8.4.247`, `onnx==1.24.0`, and `onnxscript==0.7.2` alongside `onnxruntime==1.22.1`.
  - Verified `ai-model/weights/pretrained/yolo26s.pt` (80 COCO classes, general object detector) and exported `ai-model/weights/pretrained/yolo26s.onnx` (36.5 MB); verified CPU inference via `OnnxYoloDetector`.
  - Exported `ai-model/patchcore_artifacts/backbones/wideresnet50_2_layer23.onnx` (`WideResNet50-2` layer2+layer3 feature extractor) and verified `(784, 384)` float32 patch embedding extraction on CPU via `WideResNetOnnxFeatureExtractor`.
- **Backend API Completion (`30` OpenAPI paths, `112` schemas)**:
  - Added `backend/app/api/v1/endpoints/auth.py` (`GET /api/v1/auth/me`, `POST /api/v1/auth/token`), `models.py` (`GET /api/v1/models`, `GET /api/v1/models/readiness`), `datasets.py` (`GET /api/v1/datasets`), `admin.py` (`GET /api/v1/admin/system-health`, `GET /api/v1/admin/users`, `PATCH /api/v1/admin/users/{user_id}/role`), `GET /api/v1/product-families/{family_id}`, and `GET /api/v1/reports`.
  - Regenerated `backend/openapi.json` and updated `docs/backend/API_INTEGRATION.md`, `docs/FUTURE_SUPABASE_MIGRATION.md`, and `PROJECT_STATUS.md`.
## [1.5.0] — 2026-12-19

### Verified — Approved PatchCore Banks, Real CPU Inference, Dataset Inventory, Local Demo & Complete Docs
- **Responsible**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)
- **Approved PatchCore Banks**: Built, calibrated on validation only, and approved 8 profile-isolated `WideResNet50-2` layer2+3 PatchCore memory banks (`patchcore-btad-01/02/03-top-down`, `patchcore-visa-capsules-top-down`, `patchcore-visa-pcb1/2/3/4-top-down`) with `max_train_images=60` and `coreset_samples=512`; manifest statuses `approved`, artifact SHA-256 verified.
- **Real CPU Inference**: `ai-model/reports/real_inference_verification.json` (`real_data_only=true`, `device=cpu`) records `yolo26s.pt`/`yolo26s.onnx` load and run (`0` detections on real VisA sample; COCO-80 general detector only), `WideResNet50-2` `[784,384]` float32 embedding extraction, and all 8 PatchCore banks running on real good/defect samples with valid PNG heatmaps. Single-sample observations remain separate from untouched-test manifest metrics.
- **Datasets & Provenance**: Verified VisA archive (`1,929,840,640` bytes, SHA-256 `2eb8690c...`) and BTAD archive (`1,229,193,337` bytes, SHA-256 `461c9387...`); prepared `7,556` PatchCore images (VisA `5,016` across 5 profiles + BTAD `2,540` across 3 profiles), `926` derived VisA YOLO images (`839/34/53` split), `13,361` raw images total. Plastic Shampoo Bottle remains `BLOCKED_CLOUDFLARE_GATED_DOWNLOAD` with `0` local images.
- **Backend & Tests**: Strengthened governance/readiness integration checks (8 approved PatchCore manifests, no approved YOLO manifests, `patchcore_ready=true`, `yolo_defect_ready=false`, no family `READY`). Full backend suite: **`76 passed, 1 warning in 123.56s`** (`0` failed, `0` skipped); `ai-model` suite: **`15 passed in 48.46s`**. `python -m compileall -q app tests migrations` exit `0`.
- **OpenAPI & Demo**: Regenerated `backend/openapi.json` (`53` paths, `167` schemas, `298,665` bytes). 12-step local demo (`run_public_demo_e2e.py`) exit `0` with explicitly labeled synthetic fixture (`is_real_dataset=false`, `decision=FAIL`, `quality_score=40.0`, `review_count=1`).
- **Schema Verification**: Live PostgreSQL `16.16` schema checked: **31 application tables** plus `alembic_version` (`32` public tables total), Alembic head `0006_video_inspection_tables` on both dev and test DBs.
- **Documentation**: Created `docs/ML_MODEL_DOCUMENTATION.md`, `docs/TEST_REPORT.md`, `docs/KNOWN_LIMITATIONS.md`, `docs/DEMO_GUIDE.md`; reconciled trackers and corrected table-count wording. No `frontend/` source was modified in this verification; live browser E2E and live Supabase remain unverified.

---
