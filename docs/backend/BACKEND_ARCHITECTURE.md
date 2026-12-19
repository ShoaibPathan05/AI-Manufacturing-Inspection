# Backend Architecture Specification

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)  
> **Status**: `IMPLEMENTED_AND_LOCALLY_VERIFIED` (local backend + PostgreSQL `16.16`; backend `76 passed, 1 warning in 123.56s`; Alembic head `0006_video_inspection_tables`; OpenAPI `53` paths / `167` schemas). Earlier planning statements below remain historical context; Section 9 records current implementation state.  
> **Primary References**: `Updated_Backend_Developer_Specification.pdf`, `Updated_Frontend_Developer_Specification.pdf`, `docs/shared/API_CONTRACT.md`

---

## 1. Architectural Mission & Core Principles

The FastAPI backend is the **single source of truth** for:
- Factory/tenant scoping, product profiles, reference images, and production batches.
- Image upload validation, secure object storage, and media reference persistence.
- AI/ML inference orchestration (YOLO known-defect pipeline + Anomalib/PatchCore unknown-anomaly pipeline).
- Severity and damage measurement (pixel/ratio always; physical `mm2` only when calibrated).
- Deterministic quality scoring (`0–100`) and `PASS` / `FAIL` / `MANUAL_REVIEW` decisions (never delegated to Frontend or an LLM).
- Human-in-the-loop review audit trails and dataset feedback queueing (never auto-retraining on review clicks).
- Root cause association ranking, predictive quality intelligence, analytics, and ReportLab PDF reports.

---

## 2. High-Level System & Request Lifecycle

```mermaid
flowchart LR
    FE["Frontend (React + TS)"] -->|HTTP/REST /api/v1| API["FastAPI Router + Middleware"]
    API -->|Validate| SCH["Pydantic v2 Schemas"]
    API -->|Auth & Scoping| SEC["Security & RBAC"]
    API -->|Business Logic| SVC["Service Layer"]
    SVC -->|ORM| DB[("PostgreSQL + Alembic")]
    SVC -->|Upload / Artifacts| OBJ["Object Storage (Supabase / Local S3)"]
    SVC -->|Orchestrate| ML["AI/ML Adapters (ai-model / app/ml)"]
    ML --> YOLO["YOLO Known Defects"]
    ML --> PC["Anomalib / PatchCore"]
    SVC -->|Async Jobs| WRK["Background Workers"]
    SVC -->|Reports| PDF["ReportLab PDF Builder"]
```

### Request Lifecycle Middleware & Dependencies
1. **Request ID Assignment**: Every incoming request gets or propagates a `request_id` attached to structured logs and returned in `meta.request_id` / `error.request_id`.
2. **CORS**: Narrowly configured origins from `CORS_ORIGINS`.
3. **Auth & Factory Scoping**: Dependency resolves current user/role and `factory_id` scope (or controlled demo context when auth is disabled for hackathon demo).
4. **Validation**: Pydantic v2 validates JSON/query/path parameters; malformed UUIDs return `400`/`422`; unexpected exceptions are caught globally and formatted into `{ error: { code, message, details? }, request_id }` without leaking stack traces or filesystem paths.

---

## 3. Inspection Processing Lifecycle

```mermaid
sequenceDiagram
    participant Client as Frontend
    participant API as FastAPI POST /api/v1/inspections
    participant Store as Object Storage
    participant DB as PostgreSQL
    participant Worker as Worker / Async Task
    participant AI as ML Orchestrator
    participant Rules as Severity & Quality Engine

    Client->>API: multipart/form-data (product_id, image, optional batch_id...)
    API->>API: Validate MIME, extension, size, OpenCV/PIL decode
    API->>Store: Store original image (get storage_key)
    API->>DB: Transaction: insert inspection (status='queued')
    API-->>Client: 202 Accepted { inspection_id, status: 'queued', status_url }
    Worker->>DB: Update status='processing'
    Worker->>AI: Run available models (YOLO / PatchCore)
    AI-->>Worker: Separate raw detections, anomaly maps, model_runs, warnings
    Worker->>Rules: Compute severity, area metrics, quality_score, decision (using active rule version)
    Worker->>DB: Transaction: persist defects, model_runs, score, decision, status='completed' (or 'failed')
    Client->>API: Poll GET /api/v1/inspections/{id}
    API-->>Client: 200 OK { data: Inspection }
```

---

## 4. Database Architecture (PostgreSQL + SQLAlchemy 2 + Alembic)

All primary keys are `UUID`. All timestamps are timezone-aware UTC (`TIMESTAMPTZ`).

```mermaid
erDiagram
    factories ||--o{ users : has
    factories ||--o{ products : owns
    factories ||--o{ batches : owns
    factories ||--o{ production_lines : operates
    factories ||--o{ quality_rule_versions : configures
    factories ||--o{ inspections : scopes
    factories ||--o{ reports : generates

    products ||--o{ product_reference_images : has
    products ||--o{ batches : produces
    products ||--o{ inspections : inspected_as

    production_lines ||--o{ machines : contains
    production_lines ||--o{ cameras : hosts
    production_lines ||--o{ batches : runs
    production_lines ||--o{ inspections : captures
    machines ||--o{ sensor_readings : emits
    cameras ||--o{ inspections : captures

    batches ||--o{ inspections : groups
    inspections ||--o{ defects : contains
    inspections ||--o{ model_runs : executes
    inspections ||--o{ inspection_reviews : receives
    inspection_reviews ||--o{ feedback_dataset_items : queues
```

### Initial Planning Table Inventory (PDF 2 Section 3 baseline)
1. `factories` — `id` (UUID PK), `name`, `settings` (JSONB), `created_at`
2. `users` — `id` (UUID PK), `factory_id` (FK nullable if single-tenant demo, indexed for scoping), `name`, `email`, `role`, `active`
3. `products` — `id` (UUID PK), `factory_id`, `product_code`, `name`, `category`, `description`, `inspection_criteria` (JSONB), `reference_profile_status` (`not_ready|building|ready|failed`), `active`, `created_at`, `updated_at`; **Unique constraint on `(factory_id, product_code)`**
4. `product_reference_images` — `id`, `product_id` (FK), `storage_key`, `image_type` (`normal`/`reference`), `metadata` (JSONB), `uploaded_by`, `created_at`
5. `batches` — `id`, `factory_id`, `product_id` (FK), `batch_code`, `production_line_id` (FK nullable), `planned_quantity` (nullable), `status`, `started_at`, `completed_at`, `created_at`; **Unique `batch_code` within factory**
6. `production_lines` — `id`, `factory_id`, `name`, `code`, `active`
7. `machines` — `id`, `production_line_id` (FK), `name`, `machine_code`, `machine_type`, `active`
8. `cameras` — `id`, `production_line_id` (FK), `name`, `source_type`, `config_secret_ref` (never plaintext passwords), `active`
9. `sensor_readings` — `id`, `machine_id` (FK), `metric_name` (`temperature`, `vibration`, `speed`, etc.), `numeric_value`, `unit`, `recorded_at` (time-series indexed)
10. `inspections` — `id`, `factory_id`, `product_id` (FK), `batch_id` (FK nullable), `serial_number` (nullable), `barcode_value` (nullable), `production_line_id` (FK nullable), `camera_id` (FK nullable), `image_storage_key`, `source` (`upload|webcam|ip_camera`), `status` (`queued|processing|completed|failed`), `decision` (`PASS|FAIL|MANUAL_REVIEW` nullable), `quality_score` (nullable), `quality_rule_version`, `created_at`, `completed_at`, `operator_note`
11. `defects` — `id`, `inspection_id` (FK), `defect_type`, `source` (`known_model|anomaly_model|human_review`), `severity` (`low|medium|high|critical`), `confidence` (nullable), `anomaly_score` (nullable), `bbox` (JSONB nullable, normalized `0..1` `{x, y, width, height}`), `affected_area_px` (nullable), `affected_area_ratio` (nullable), `affected_area_mm2` (nullable), `evidence_storage_key` (nullable), `heatmap_storage_key` (nullable)
12. `model_runs` — `id`, `inspection_id` (FK), `model_name`, `model_version`, `inference_status`, `parameters` (JSONB), `warnings` (JSONB), `duration_ms`, `created_at`
13. `quality_rule_versions` — `id`, `factory_id`, `version`, `rules` (JSONB), `active_from`, `created_by`
14. `inspection_reviews` — `id`, `inspection_id` (FK), `reviewer_id`, `action` (`confirm_defect|false_positive|correct_defect_type|change_severity|accept_with_reason`), `corrected_defect_type` (nullable), `corrected_severity` (nullable), `reason`, `created_at`
15. `feedback_dataset_items` — `id`, `review_id` (FK), `image_storage_key`, `label_status`, `dataset_version` (nullable), `included_in_training` (boolean default `false`)
16. `reports` — `id`, `factory_id`, `requested_by`, `filters` (JSONB), `status`, `storage_key` (nullable), `error_message` (nullable), `created_at`, `completed_at`
17. *(Optional if Copilot enabled)* LLM audit/interaction metadata table.

### Required Database Indexes
Add indexes on `inspections`: `factory_id`, `product_id`, `batch_id`, `created_at`, `decision`, `status`; on `defects`: `defect_type`, `inspection_id`; and on `sensor_readings`: `(machine_id, metric_name, recorded_at)`.

---

## 5. AI Integration Architecture

- Backend integrates AI/ML through modular adapters in `backend/app/integrations/ai_model/` (or `app/ml/` adapters interfacing with `ai-model/` modules coordinated by Developer 1 — Shoaib Pathan; never bypassing clean adapter boundaries or fabricating model outputs).
- **Known Defect Adapter (YOLO)**: Returns class label, `confidence`, normalized `bbox`, `model_version`.
- **Unknown Anomaly Adapter (Anomalib/PatchCore)**: Uses product-specific memory-bank artifact built from `product_reference_images`. Returns `anomaly_score`, heatmap artifact, normalized localization `bbox`, and label `"Unknown anomaly"`.
- **Orchestrator**: Runs available models, gracefully handles one unavailable model without fabricating metrics (`confidence: null` / `anomaly_score: null`), persists `model_runs` per model, and preserves traceability between known detections and unknown anomalies.

---

## 6. Quality Decision & Human Review Lifecycles

### Quality Decision Lifecycle
1. Measure affected pixel area (`mask` count preferred; `bbox` area flagged as rough upper bound) and `affected_area_ratio = affected_pixels / total_valid_product_pixels`.
2. Compute `affected_area_mm2` **only** if camera calibration + perspective/scale reference exists; otherwise `null` with warning `calibration_missing`.
3. Assign rule-driven `severity` (`low|medium|high|critical`).
4. Compute deterministic `quality_score = max(0, 100 - sum(penalties))` with per-defect caps and deduplication rules.
5. Evaluate decision policy: critical defects first → score thresholds → uncertainty / unknown anomalies / missing evidence → assign `PASS`, `FAIL`, or `MANUAL_REVIEW`, snapshotting `quality_rule_version`.

### Human Review Lifecycle
```mermaid
stateDiagram-v2
    [*] --> pending: Inspection completed
    pending --> confirmed: confirm_defect / accept_with_reason
    pending --> rejected: false_positive
    pending --> corrected: correct_defect_type / change_severity
    confirmed --> corrected: Subsequent audit edit
```
- Original AI `defects` and `model_runs` remain immutable.
- Every review appends an `inspection_reviews` audit row (reviewer, timestamp, action, previous value, corrected value, reason) and creates a `feedback_dataset_items` entry (`included_in_training=false`) for data steward curation.

---

## 7. Storage & Error Handling Architecture

- **Storage**: Images, heatmaps, reference images, and generated PDF reports are persisted in configured object storage (e.g., Supabase Storage or S3-compatible store; local safe storage adapter only for isolated dev/tests with path-traversal protection). PostgreSQL stores `storage_key` only—never raw large BLOBs. Serve via signed/authorized URLs.
- **Upload Validation**: Verify allowed MIME types, extensions, max byte size (`413` if exceeded), and valid image decoding via Pillow/OpenCV (`400` if malformed). Strip/sanitize filenames; generate UUID storage keys.
- **Error Handling**: Structured JSON logs containing `request_id` and `inspection_id` (no secrets, no raw bytes, no PII). Global FastAPI exception handlers convert validation, domain, storage, and AI errors into the standard error envelope.

---

## 8. Planned Backend Folder & File Ownership Map

| Path | Purpose | Expected Contents | Owner | Implementation Phase |
| :--- | :--- | :--- | :--- | :--- |
| `backend/README.md` | Backend guide | Stack, setup, run, API & troubleshooting docs | Dev 1 (Shoaib) | Phase 1 (Prepared) |
| `backend/AGENTS.md` | Backend agent manual | Mandatory rules & continuous tracking protocol | Dev 1 (Shoaib) | Phase 1 (Prepared) |
| `backend/.env.example` | Backend env template | DB, storage, CORS, auth, AI, upload config keys | Dev 1 (Shoaib) | Phase 1 (Prepared) |
| `backend/requirements.txt` | Python dependencies | FastAPI, SQLAlchemy, Alembic, psycopg, ReportLab, pytest, etc. | Dev 1 (Shoaib) | Phase 3 |
| `backend/alembic.ini` | Migration config | Alembic entrypoint & logging configuration | Dev 1 (Shoaib) | Phase 6 |
| `backend/app/main.py` | App entrypoint | FastAPI instance, middleware, CORS, lifespan, `/health` | Dev 1 (Shoaib) | Phase 7 |
| `backend/app/core/` | Core infrastructure | `config.py`, `logging.py`, `security.py`, `exceptions.py` | Dev 1 (Shoaib) | Phase 3 & 7 & 22 |
| `backend/app/db/` | Database wiring | `base.py`, `session.py`, engine & session dependency | Dev 1 (Shoaib) | Phase 4 |
| `backend/app/models/` | ORM models | SQLAlchemy 2 models for all 16 tables + indexes | Dev 1 (Shoaib) | Phase 5 |
| `backend/app/schemas/` | Validation contracts | Pydantic v2 request/response envelopes & DTOs | Dev 1 (Shoaib) | Phase 7–21 |
| `backend/app/repositories/` | Data access | Query builders with `factory_id` scoping & pagination | Dev 1 (Shoaib) | Phase 8–21 |
| `backend/app/api/v1/` | REST API routes | `router.py`, `deps.py`, and domain endpoints | Dev 1 (Shoaib) | Phase 7–21 |
| `backend/app/services/` | Domain services | Products, batches, storage, inspections, severity/scoring, review, root cause, prediction, analytics, reports, optional copilot | Dev 1 (Shoaib) | Phase 8–21 |
| `backend/app/integrations/ai_model/` | AI adapter layer | Clean wrappers calling `ai-model/` (YOLO, PatchCore, measurement, orchestrator) | Dev 1 (Shoaib — AI/ML integration coordination) | Phase 12–15 |
| `backend/app/workers/` | Background execution | Async inspection & PDF report job runners | Dev 1 (Shoaib) | Phase 11 & 21 |
| `backend/migrations/` | Alembic scripts | `env.py` and versioned schema migrations | Dev 1 (Shoaib) | Phase 6 |
| `backend/storage/` | Local dev storage | Safe local fallback directory (gitignored binaries) | Dev 1 (Shoaib) | Phase 10 |
| `backend/tests/` | Backend tests | `unit/`, `integration/`, `ml/` adapter tests | Dev 1 (Shoaib) | Phase 23–24 |

---

## 9. Current Implementation Snapshot (2026-12-19)

- **Schema**: Live PostgreSQL `16.16` dev and test DBs both run Alembic head `0006_video_inspection_tables` (`0001`–`0006` linear chain) with **31 application tables plus `alembic_version` = 32 public-schema tables**. The historical baseline above listed the initial 16 tables; later additive migrations added RBAC/governance/registry tables, storage metadata, and video inspection tables. Full inventory: [../DATABASE_DOCUMENTATION.md](../DATABASE_DOCUMENTATION.md).
- **API**: `backend/openapi.json` exported from the live FastAPI app contains `53` paths and `167` component schemas (`298,665` bytes). Route groups include auth/RBAC, users, products/reference images, batches, inspections/reviews/root-cause/prediction, dashboard/analytics, reports, video inspections, product families, models/health/readiness/versions/profiles, datasets/coverage/provenance, demo samples, admin system-health/users/audit/config/models/registries-sync, and local signed storage. Reference: [../API_DOCUMENTATION.md](../API_DOCUMENTATION.md).
- **Auth/Storage**: `AUTH_MODE=demo` and `AUTH_MODE=jwt` verified; `demo` intentionally returns `404` for `/auth/register`, `/auth/login`, `/auth/logout` while `/auth/me`, `/auth/roles`, `/auth/token` remain available. `STORAGE_BACKEND=local` is active; live Supabase is deferred/unverified.
- **AI Integration**: `backend/app/integrations/ai_model/` orchestrates independent known-defect and unknown-anomaly channels without mixing scores. Local CPU runtime verified with pretrained COCO `yolo26s` (not a defect model) and 8 approved, profile-isolated PatchCore memory banks. Live health is `overall_status=partial`, `patchcore_ready=true`, `yolo_defect_ready=false`; readiness is `electronic_pcbs=LIMITED`, `plastic_products=PROXY_ONLY`, other families `INSUFFICIENT_REFERENCE_DATA`; no family is `READY`.
- **Evidence**: Backend suite `76 passed, 1 warning in 123.56s`; `ai-model` suite `15 passed in 48.46s`; 12-step demo exit `0` using explicitly labeled synthetic fixtures/test doubles; real CPU inference report [`ai-model/reports/real_inference_verification.json`](../../ai-model/reports/real_inference_verification.json); tests record in [../TEST_REPORT.md](../TEST_REPORT.md).
- **Frontend boundary**: Source is present in `frontend/` (React/Vite/TS, API client, Vitest files), but live browser E2E, frontend tests, and build were not executed in this verification. Developer 2 formal sign-off remains `PENDING_APPROVAL`.

### Documentation Traceability

| Field | Value |
| :--- | :--- |
| **Status** | Backend architecture implemented and locally verified; Supabase deferred, no `READY` family, live frontend E2E unverified |
| **Location** | `backend/`, `backend/migrations/`, `backend/app/`, `docs/backend/` |
| **Verification** | Backend `76 passed, 1 warning in 123.56s`; live schema `0006_video_inspection_tables`; OpenAPI `53` paths / `167` schemas; demo exit `0` |
| **Evidence** | [`backend/openapi.json`](../../backend/openapi.json), [`docs/DATABASE_DOCUMENTATION.md`](../DATABASE_DOCUMENTATION.md), [`docs/TEST_REPORT.md`](../TEST_REPORT.md), manifests under `ai-model/manifests/` |
| **Issues** | No defect-specific YOLO; no family `READY`; no public READY-profile promotion; live Supabase and live frontend E2E unverified |
| **Dependencies** | PostgreSQL `16.16`, Python `3.11.9`, local `.env`, approved CPU artifacts, optional future Supabase credentials, Dev 2 frontend verification |
| **Real vs Mock** | Real PostgreSQL/HTTP/integration tests and CPU artifacts are separated from synthetic demo fixtures, test doubles, and mocked Supabase routing |
