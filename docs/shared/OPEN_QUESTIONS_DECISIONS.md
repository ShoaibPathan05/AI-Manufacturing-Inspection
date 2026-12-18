# Open Questions Decision Record & BE-08–BE-10 Readiness Audit

> **Status**: `PROPOSED — PENDING_APPROVAL` (Does **not** override `docs/shared/API_CONTRACT.md` until explicitly signed off by the required developers)  
> **Prepared By**: Developer 1 — Shoaib Pathan (Backend Developer)  
> **Date**: 2026-12-18  
> **Reference Contract**: [API_CONTRACT.md](API_CONTRACT.md) (`Shared Contract v1.0` + proposed `v1.1-PROPOSED (Rev 2)`, Section 7 `BE-02`)  
> **Team Structure Correction (2026-12-18)**: The project team has **only two developers** — **Developer 1 — Shoaib Pathan** (Backend, Database, API decisions, AI/ML integration coordination, backend testing) and **Developer 2 — Frontend Developer** (Frontend UI, API integration, workflows, frontend compatibility approval). There is **no separate third AI/ML developer (no Developer 3)**. Ownership below has been explicitly corrected from the earlier 3-developer draft without changing underlying technical requirements or silently waiving approvals. For AI/ML-related decisions (`OQ-07`, `OQ-08`), Developer 1 reviews/approves the backend integration contract while actual AI/ML model implementation and outputs require later technical verification and are **not tested or validated yet**.
> **Approval Artifacts**: [TEAM_APPROVAL_DEV1.md](TEAM_APPROVAL_DEV1.md) · [TEAM_APPROVAL_DEV2.md](TEAM_APPROVAL_DEV2.md) · [TEAM_APPROVAL_TRACKER.md](TEAM_APPROVAL_TRACKER.md)
> **PDF Availability Note**: Neither `Updated_Backend_Developer_Specification.pdf` nor `Updated_Frontend_Developer_Specification.pdf` is committed inside this repository (`AI-Manufacturing-Inspection/`). All PDF citations below come directly from the verified page-referenced reconciliation already recorded in [API_CONTRACT.md](API_CONTRACT.md) and [../backend/BACKEND_ARCHITECTURE.md](../backend/BACKEND_ARCHITECTURE.md). Original PDFs were not reread for this task.

---

## 1. Decision Summary

The backend lead recorded the following proposed MVP defaults for team review. They are **proposals only**; no team approval is claimed. Every item below remains `PENDING_APPROVAL` until the named developers sign off and `docs/shared/API_CONTRACT.md` is explicitly amended.

| ID | Proposed Decision (Backend Lead Proposal) | Implementable Behind Injectable / Configurable Interface? | Team Approval Status | Must Remain Blocked Until Approved? |
| :--- | :--- | :--- | :--- | :--- |
| `OQ-01` | `AUTH_MODE=demo` default; injectable `CurrentContext`; no `/api/v1/auth/*` routes | **Yes** — injectable `CurrentContext` dependency | `PENDING_APPROVAL` (`Dev 1 + Dev 2`) | New auth routes and production auth behavior: **Yes**. Demo context wiring is gated by approval. |
| `OQ-02` | `GET /api/v1/batches` and `POST /api/v1/batches` only; no `{batch_id}` detail/patch routes | **Yes** — baseline `GET`/`POST` only | `PENDING_APPROVAL` (`Dev 1 + Dev 2`) | `GET/PATCH /api/v1/batches/{batch_id}`: **Yes**. |
| `OQ-03` | Keep optional nullable `production_line_id` / `camera_id`; defer line/machine/camera CRUD and lookup routes | **Yes** — optional UUID validation in schemas/services | `PENDING_APPROVAL` (`Dev 1 + Dev 2`) | New `/production-lines`, `/machines`, `/cameras` routes: **Yes**. |
| `OQ-04` | `report_type` + `inspection_id` / `filters`; signed `download_url`; no report listing endpoint | **Yes** — schema and storage-interface boundary | `PENDING_APPROVAL` (`Dev 1 + Dev 2`) | Report request/response contract and list route: **Yes**. |
| `OQ-05` | Exact dashboard `kpis`, `recent_inspections`, `defect_distribution`, `batch_trend`, `line_camera_summary` keys | **Yes** — response schema | `PENDING_APPROVAL` (`Dev 1 + Dev 2`) | Dashboard response contract: **Yes**. |
| `OQ-06` | Analytics query parameters and five period/comparison sections | **Yes** — response schema | `PENDING_APPROVAL` (`Dev 1 + Dev 2`) | Analytics response contract: **Yes**. |
| `OQ-07` | Configurable `rules` JSONB: thresholds, severity penalties, caps, IoU deduplication, explicit overrides | **Yes** — DB-backed configurable `QualityRuleVersion.rules` | `PENDING_APPROVAL` (`Dev 1 + Dev 2`; Dev 1 backend integration contract; model behavior requires later technical verification) | Quality-rule schema and public settings API: **Yes**. |
| `OQ-08` | Preserve top-level `model_summary` keys; add `models.known_defect` and `models.unknown_anomaly`; keep confidence and anomaly score distinct | **Yes** — mapping from persisted `model_runs` | `PENDING_APPROVAL` (`Dev 1 + Dev 2`; Dev 1 backend integration contract; model behavior requires later technical verification) | Dual-model summary contract: **Yes**. |
| `REF-01` | Reference-image upload multipart field name `images`; multiple files per request | **Yes** — request schema | `PENDING_APPROVAL` (`Dev 2`) | Reference-image endpoint request/response contract: **Yes**. |
| `STG-01` | Local signed-storage route `GET /api/v1/storage/{storage_key:path}` | **Yes** — local storage adapter boundary | `PENDING_APPROVAL` (`Dev 1 + Dev 2`) | Local signed URL retrieval route: **Yes**. |

### Summary by Category

- **Proposed decisions accepted by backend lead (proposal status only)**: `OQ-01` through `OQ-08`, `REF-01`, and `STG-01`. These are backend-lead proposals recorded for team review, not team approvals.
- **Still pending team approval**: `OQ-01` through `OQ-08`, `REF-01`, and `STG-01`.
- **Can be implemented behind injectable/configurable interfaces**: `CurrentContext` authentication boundary (`OQ-01`), optional UUID validation (`OQ-03`), report storage URL interface (`OQ-04`), DB-backed rule configuration (`OQ-07`), and persisted `model_runs` mapping (`OQ-08`). Implementation must still wait for the required approvals and is **not** started by this task.
- **Must remain blocked until approved**: `/api/v1/auth/*` routes, `GET/PATCH /api/v1/batches/{batch_id}`, production-line/machine/camera CRUD or lookup routes, the report listing endpoint, dashboard/analytics public JSON schemas, quality-rule `rules` JSONB schema, dual-model `model_summary` shape, the reference-image multipart field, and the local signed-storage route.
- **Separate non-decision blockers & technical verification**: local PostgreSQL (`BLK-005`) was resolved on 2026-12-18 (PostgreSQL `16.16` running on `127.0.0.1:5432`, `alembic upgrade head` -> `0001_initial_schema`, `45/45` pytest pass against `manufacturing_inspection_test`); however, live `ai-model/` delivery/integration, live Supabase Storage testing, and actual model behavior verification (`OQ-07`/`OQ-08`) remain open.

---

## 2. Question-by-Question Decision Proposals

### `OQ-01` — Authentication & Session Endpoints

- **PDF Evidence**: PDF 1 p8 allows `/login (only if auth configured)` or clearly documented demo mode; PDF 2 p3/p5 allows optional Supabase auth or controlled mock login for demo. Neither PDF defines `/api/v1/auth/*` routes in the Shared Endpoint Catalogue (p4).
- **Proposed Decision**:
  1. Default to **`AUTH_MODE=demo`** for the MVP.
  2. Implement an injectable **`CurrentContext`** dependency exposing `factory_id`, `user_id`, and `role`.
  3. In demo mode, resolve the seeded `DEMO_FACTORY_ID`, `DEMO_ADMIN_ID`, and `role="admin"` from `backend/app/db/seed.py`.
  4. Keep authentication architecture extensible for future JWT/Supabase authentication.
  5. Do **not** invent login, registration, or `/api/v1/auth/*` routes.
  6. Clearly identify demo behavior as development/demo context. Never represent demo authentication as production security.
- **Rationale**: Satisfies the explicit PDF demo-mode allowance, avoids unapproved auth endpoints during the hackathon, and provides a clean factory-scoping interface that can later be replaced by real JWT verification without rewriting domain endpoints.
- **Affected Backend Modules**: `backend/app/core/config.py` (`AUTH_MODE`), `backend/app/api/deps.py` (`CurrentContext`), `backend/app/db/seed.py` (demo IDs), and all future repositories/services that consume `factory_id` / `user_id`.
- **Frontend Integration Impact**: No login gate is required in demo mode. Frontend shows a visible `"Demo Mode"` indicator per PDF 1 p8 and does not call uncatalogued `/api/v1/auth/*` routes.
- **AI/ML Impact**: None.
- **Responsible Developers**: Developer 1 (Shoaib Pathan — Backend) + Developer 2 (Frontend Developer). *(Corrected from legacy `Developer 2 + Developer 3` naming.)*
- **Approval Status**: **`PENDING_APPROVAL`**.
- **Blocking Phase**: `BE-22` (soft dependency for `BE-08` factory scoping).

---

### `OQ-02` — Batch Detail / Update Routes

- **PDF Evidence**: The Shared Endpoint Catalogue (p4) specifies `GET /api/v1/batches` and `POST /api/v1/batches` only. PDF 1 p7 mentions batch status/dates, but `GET/PATCH /api/v1/batches/{batch_id}` are omitted from the catalogue.
- **Proposed Decision**:
  1. Keep **`GET /api/v1/batches`** and **`POST /api/v1/batches`** only for the MVP.
  2. Do **not** add `GET /api/v1/batches/{batch_id}` or `PATCH /api/v1/batches/{batch_id}` unless frontend requirements confirm they are needed and the team explicitly amends `API_CONTRACT.md`.
  3. Batch list/create responses may expose full batch fields (`id`, `factory_id`, `product_id`, `batch_code`, `production_line_id`, `planned_quantity`, `status`, `started_at`, `completed_at`, `created_at`).
- **Rationale**: Strictly follows the documented catalogue and avoids scope creep. `GET /api/v1/inspections?batch_id=...` and `GET /api/v1/batches` cover MVP batch selection and filtering.
- **Affected Backend Modules**: `backend/app/schemas/batch.py`, `backend/app/repositories/batch_repo.py`, `backend/app/services/batches/service.py`, `backend/app/api/v1/endpoints/batches.py` (all planned, not created).
- **Frontend Integration Impact**: Batch creation modal, batch selector on upload, and batch list filter work. Frontend must confirm whether a batch detail page or batch-close action is planned before requesting `GET/PATCH`.
- **AI/ML Impact**: None.
- **Responsible Developers**: Developer 1 (Shoaib Pathan — Backend) + Developer 2 (Frontend Developer). *(Corrected from legacy `Developer 2 + Developer 3` naming.)*
- **Approval Status**: **`PENDING_APPROVAL`**.
- **Blocking Phase**: `BE-09`.

---

### `OQ-03` — Production Line, Machine & Camera Lookups

- **PDF Evidence**: PDF 2 p4 and PDF 1 p4 classify camera/machine/sensor endpoints as advanced scope that must be documented before implementation. `POST /api/v1/inspections` accepts optional `production_line_id` and `camera_id` UUIDs, and PDF 1 p8 lists `/settings/cameras`.
- **Proposed Decision**:
  1. Keep `production_line_id` and `camera_id` as **optional nullable UUIDs** where specified on batches and inspections.
  2. Validate the referenced row and factory scope when a non-null UUID is supplied; return `404` for a missing or out-of-scope reference.
  3. Defer production-line, machine, and camera CRUD and lookup endpoints beyond the MVP.
  4. Do **not** invent lookup endpoints such as `GET /api/v1/production-lines` or `GET /api/v1/cameras`.
  5. Any browser camera selection uses local `navigator.mediaDevices.enumerateDevices()` with `source="webcam"` rather than a backend camera lookup.
- **Rationale**: Prevents scope creep into RTSP/fleet credential management (`cameras.config_secret_ref`) during the hackathon while keeping the schema ready for later root-cause joins.
- **Affected Backend Modules**: `backend/app/schemas/batch.py`, `backend/app/schemas/inspection.py`, future repositories/services for batch/inspection validation; no new route module.
- **Frontend Integration Impact**: Frontend sends `source: "upload" | "webcam"` without requiring line or camera dropdowns. Any populated line/camera picker requires an approved contract amendment first.
- **AI/ML Impact**: None.
- **Responsible Developers**: Developer 1 (Shoaib Pathan — Backend) + Developer 2 (Frontend Developer). *(Corrected from legacy `Developer 2 + Developer 3` naming.)*
- **Approval Status**: **`PENDING_APPROVAL`**.
- **Blocking Phase**: Advanced / Post-MVP (soft dependency for `BE-09` and `BE-11`).

---

### `OQ-04` — Reports Contract

- **PDF Evidence**: PDF 2 p8 defines `reports.filters` JSONB and ReportLab PDF generation; PDF 1 p7 specifies date/product/batch/line filters and `GET /api/v1/reports/{report_id}` returning a download URL. Exact `POST` body keys, whether a report list route is needed, and whether download uses a signed URL or a `/download` route are unspecified.
- **Proposed Decision**:
  1. **`POST /api/v1/reports`** request body accepts `report_type` (`inspection` | `summary`), `inspection_id` (for individual inspection reports), and `filters` (for filtered/group reports). Normalized filters are persisted in `reports.filters`.
  2. Return a **signed download URL** in the completed report response via the configured storage adapter.
  3. Keep `GET /api/v1/reports/{report_id}` as the status/download-URL endpoint.
  4. Do **not** add an undocumented report listing endpoint.
- **Rationale**: Covers both individual audit PDFs and filtered/group reports, matches the `reports.filters` JSONB column, and reuses the configured storage-signing mechanism without adding a separate download endpoint.
- **Affected Backend Modules**: `backend/app/schemas/report.py`, `backend/app/services/reports/*`, `backend/app/workers/report_worker.py`, `backend/app/api/v1/endpoints/reports.py`, and `backend/app/services/storage/*`.
- **Frontend Integration Impact**: Report viewer submits the documented `report_type` body, polls `GET /api/v1/reports/{report_id}`, and opens `download_url` when completed. No report history/archive UI is assumed.
- **AI/ML Impact**: None.
- **Responsible Developers**: Developer 1 (Shoaib Pathan — Backend) + Developer 2 (Frontend Developer). *(Corrected from legacy `Developer 2 + Developer 3` naming.)*
- **Approval Status**: **`PENDING_APPROVAL`**.
- **Blocking Phase**: `BE-21`.

---

### `OQ-05` — Dashboard Response

- **PDF Evidence**: PDF 1 p7 and PDF 2 p4 specify KPI summary (total, pass/fail rates, manual-review count, defect rate, average score), recent inspections, defect distribution, batch trend, and active line/camera summaries, without an explicit JSON example.
- **Proposed Decision**: Lock the proposed `GET /api/v1/dashboard/overview` response `data` to these exact keys and types:
  - `kpis`: `{ total_inspections: int, pass_count: int, fail_count: int, manual_review_count: int, pass_rate: float, fail_rate: float, defect_rate: float, average_quality_score: float | null }`
  - `recent_inspections`: array of `{ inspection_id: UUID, product_id: UUID, product_name: string, batch_id: UUID | null, status: string, decision: string | null, quality_score: float | null, defect_count: int, created_at: ISO 8601 UTC }`
  - `defect_distribution`: array of `{ defect_type: string, count: int, percentage: float }`
  - `batch_trend`: array of `{ batch_id: UUID, batch_code: string, total_inspections: int, pass_rate: float, average_quality_score: float | null }`
  - `line_camera_summary`: `{ active_lines: int, active_cameras: int, lines: [{ production_line_id: UUID, line_name: string, active: bool, inspection_count: int }] }`
  - Rates use `0.0–100.0` percentages. `average_quality_score` is `null` when no scored inspections exist.
- **Rationale**: Covers every dashboard widget named in the PDFs with unambiguous `snake_case` keys and explicit empty-data behavior. `kpis`, `recent_inspections`, and trend data are directly named in requirements; `defect_distribution`, `batch_trend`, and `line_camera_summary` are proposed concrete keys where the PDFs are conceptual only.
- **Affected Backend Modules**: `backend/app/schemas/analytics.py`, `backend/app/services/analytics/service.py`, `backend/app/api/v1/endpoints/dashboard.py` (all planned).
- **Frontend Integration Impact**: Dashboard KPI cards, recent-inspection table, and overview charts can bind to typed response models matching these keys.
- **AI/ML Impact**: None.
- **Responsible Developers**: Developer 1 (Shoaib Pathan — Backend) + Developer 2 (Frontend Developer). *(Corrected from legacy `Developer 2 + Developer 3` naming.)*
- **Approval Status**: **`PENDING_APPROVAL`**.
- **Blocking Phase**: `BE-20`.

---

### `OQ-06` — Defect Analytics Response

- **PDF Evidence**: PDF 1 p7 specifies defect trends, common categories, pass/fail trends, severity distribution, and batch/line comparisons. Predictive-quality fields are separately defined in PDF 2 p9 (`forecast_window`, `risk_level`, `predicted_defect_rate`, `uncertainty`, `training_data_range`, `sample_count`, `model_version`, `generated_at`, `warnings`). Exact query parameters and nested JSON keys for `/api/v1/analytics/defects` are unspecified.
- **Proposed Decision**:
  1. Query parameters: `date_from`, `date_to`, `product_id`, `batch_id`, `production_line_id`, and `granularity` (`day` | `week`, default `day`).
  2. Response sections: `summary` (`total_inspections`, `total_defects`, `defect_rate`) plus five period/comparison sections:
     - `defect_trend`: `{ period, total_inspections, defect_count, defect_rate }[]`
     - `pass_fail_trend`: `{ period, pass_count, fail_count, manual_review_count }[]`
     - `common_categories`: `{ defect_type, count, percentage }[]`
     - `severity_distribution`: `{ low, medium, high, critical }`
     - `batch_comparisons`: `{ batch_id, batch_code, total_inspections, defect_count, pass_rate, average_quality_score }[]` and `line_comparisons`: `{ production_line_id, line_name, total_inspections, defect_count, pass_rate }[]`
  3. Empty or insufficient data returns zeroed summary values and empty arrays. Do not fabricate analytics values or imply data exists when it does not.
- **Rationale**: Gives frontend charts stable, uniform period-indexed schemas for every chart group in PDF 1 p7 while keeping absent data explicit.
- **Affected Backend Modules**: `backend/app/schemas/analytics.py`, `backend/app/services/analytics/service.py`, `backend/app/api/v1/endpoints/analytics.py` (all planned).
- **Frontend Integration Impact**: Analytics page filter controls and chart series can bind to documented keys.
- **AI/ML Impact**: None.
- **Responsible Developers**: Developer 1 (Shoaib Pathan — Backend) + Developer 2 (Frontend Developer). *(Corrected from legacy `Developer 2 + Developer 3` naming.)*
- **Approval Status**: **`PENDING_APPROVAL`**.
- **Blocking Phase**: `BE-20`.

---

### `OQ-07` — Quality Rules

- **PDF Evidence**: PDF 2 p5/p7/p8 defines `quality_rule_versions.rules` JSONB and demo defaults (`PASS >= 90`, `MANUAL_REVIEW 70–89` or unresolved anomaly, `FAIL < 70` or critical defect). Exact `rules` JSONB property names need team alignment. `backend/app/db/seed.py` currently seeds only `pass_min_score` and `manual_review_min_score` plus `is_demo_default` and a note.
- **Proposed Decision**:
  1. Use **configurable thresholds and rule settings** stored in `QualityRuleVersion.rules` JSONB.
  2. Proposed `rules` schema:
     ```json
     {
       "pass_min_score": 90.0,
       "manual_review_min_score": 70.0,
       "severity_penalties": { "low": 5.0, "medium": 15.0, "high": 30.0, "critical": 100.0 },
       "per_defect_max_penalty": 40.0,
       "max_total_penalty_per_type": 60.0,
       "deduplication_iou_threshold": 0.5,
       "critical_defect_types": ["crack", "hole"],
       "fail_on_critical_defect": true,
       "manual_review_on_unknown_anomaly": true,
       "manual_review_min_confidence": 0.5,
       "is_demo_default": true
     }
     ```
  3. Support defect penalties, score caps, IoU-related deduplication settings, and explicit overrides only where justified by the current architecture.
  4. Keep the documented demo thresholds (`90.0` / `70.0`) as **demo defaults**, not universal manufacturing standards.
  5. The **backend owns** the final `quality_score` (`0–100`) and `PASS` / `FAIL` / `MANUAL_REVIEW` decision; never delegate them to frontend or an LLM.
  6. `PATCH /api/v1/settings/quality-rules` creates a new `QualityRuleVersion` row and never mutates past inspections.
- **Rationale**: Extends the existing seed keys and implements the configurable penalty/cap/deduplication/override behavior described in the architecture plan while keeping historical decisions explainable via `quality_rule_version`.
- **Affected Backend Modules**: `backend/app/core/config.py`, `backend/app/db/seed.py`, `backend/app/schemas/quality_rules.py`, `backend/app/services/quality_rules/*`, `backend/app/api/v1/endpoints/settings.py` (planned).
- **Frontend Integration Impact**: Settings UI receives exact field names/defaults and validation constraints; Results UI displays `quality_rule_version`.
- **AI/ML Impact**: There is **no separate AI/ML developer** in the team structure. Developer 1 (Shoaib Pathan) owns AI/ML integration coordination and reviews/approves the proposed backend integration contract; however, actual defect class labels for `critical_defect_types`, confidence threshold alignment (`manual_review_min_confidence`), and real model inference behavior remain **untested/unvalidated** and require **later technical verification** against actual `ai-model/` implementations. AI/ML never owns the final decision.
- **Responsible Developers**: Developer 1 (Shoaib Pathan — Backend & AI/ML integration contract) + Developer 2 (Frontend Developer — Settings/Results compatibility). *(Corrected from legacy `Developer 1 + Developer 2 + Developer 3` naming.)*
- **Approval Status**: **`PENDING_APPROVAL`**.
- **Blocking Phase**: `BE-16`.

---

### `OQ-08` — Combined Model Summary

- **PDF Evidence**: PDF 2 p5 shows `model_summary` as one object (`model_name`, `model_version`, `inference_status`, `warnings`), while p8 requires keeping known detections and unknown anomalies separately traceable and persisting `model_runs`. Exact dual-model summary shape needs sign-off.
- **Proposed Decision**:
  1. Preserve the documented top-level `model_summary` keys.
  2. Add nested **`models.known_defect`** and **`models.unknown_anomaly`** sections derived from persisted `model_runs`.
  3. Keep YOLO `confidence` and PatchCore `anomaly_score` distinct fields. Never combine them into one misleading confidence score.
  4. Keep unavailable model outputs nullable or explicitly marked `unavailable`; never fabricate `0` or success.
- **Proposed Shape**:
  ```json
  {
    "model_name": "YOLO + PatchCore",
    "model_version": "yolo:<version-or-unavailable> | patchcore:<version-or-unavailable>",
    "inference_status": "success | partial | unavailable | failed",
    "warnings": ["Physical area unavailable: camera calibration missing"],
    "models": {
      "known_defect": {
        "model_name": "YOLOv8",
        "model_version": null,
        "inference_status": "success | unavailable | failed",
        "duration_ms": null,
        "warnings": []
      },
      "unknown_anomaly": {
        "model_name": "PatchCore",
        "model_version": null,
        "inference_status": "success | unavailable | failed",
        "duration_ms": null,
        "warnings": []
      }
    }
  }
  ```
- **Rationale**: Backward-compatible with Section 5.2's top-level keys while preserving independent status, version, latency, and warnings for each model. Mirrors the `/health` readiness structure already implemented in `backend/app/main.py`.
- **Affected Backend Modules**: `backend/app/integrations/ai_model/orchestrator.py`, `backend/app/schemas/inspection.py`, `backend/app/api/v1/endpoints/inspections.py`, and `backend/app/models/inspection.py` (`ModelRun` read mapping; no schema change required by this proposal).
- **Frontend Integration Impact**: Results screen can show an overall inference status and distinct status pills for Known Defect Detection (YOLO) vs Unknown Anomaly Detection (PatchCore), while rendering `confidence` and `anomaly_score` separately.
- **AI/ML Impact**: There is **no separate AI/ML developer** in the team structure. Developer 1 (Shoaib Pathan) owns AI/ML integration coordination and reviews/approves the proposed backend integration contract so the backend orchestrator preserves distinct model names, versions, inference statuses, warnings, `confidence`, and `anomaly_score` without merging or counterfeiting outputs. Actual YOLO/PatchCore model implementations, latency, and score outputs have **not** been tested or validated and require **later technical verification**.
- **Responsible Developers**: Developer 1 (Shoaib Pathan — Backend & AI/ML integration contract) + Developer 2 (Frontend Developer — Results UI compatibility). *(Corrected from legacy `Developer 1 + Developer 2 + Developer 3` naming.)*
- **Approval Status**: **`PENDING_APPROVAL`**.
- **Blocking Phase**: `BE-12`–`BE-14` (`BE-11` response mapping).

---

## 3. Reference Images Multipart Field Decision (`REF-01`)

For **`POST /api/v1/products/{product_id}/reference-images`**, the proposed multipart field name is **`images`**, intended to support multiple reference images in one request.

- **Approval Status**: **`PENDING_APPROVAL`** — Developer 2 (Frontend Developer). *(Corrected from legacy `Developer 3` naming.)*
- **Request**:
  - `Content-Type: multipart/form-data`
  - `images`: repeatable file field, required, at least one file.
  - Optional `image_type`: `normal` (default) or `reference`.
- **Accepted Formats**: JPEG (`.jpg`, `.jpeg`), PNG (`.png`), WebP (`.webp`) based on existing `upload_validator.py` rules and `ALLOWED_IMAGE_MIME_TYPES`.
- **Maximum File Size**: `MAX_UPLOAD_SIZE_MB` per file (default `10` MB), based on existing configuration. No existing upload-validation limit is changed.
- **Multiple-File Behavior**:
  - Every file is validated independently for filename safety, MIME, extension, decoded format, size, and image integrity.
  - The request is atomic: if any file fails, no file from that request is persisted and no rows are committed.
  - Stored keys use UUID-based paths (for example `products/<product_id>/<uuid>.<ext>`); client filenames never influence storage paths.
- **Validation Failure Behavior**:
  - `400 INVALID_FILE_TYPE` / `MALFORMED_IMAGE` for unsafe filename, unsupported MIME/extension, disguised content, corrupt/truncated/undecodable image.
  - `413 FILE_TOO_LARGE` when any file exceeds the configured size limit.
  - `404 RESOURCE_NOT_FOUND` when `product_id` does not exist in the current factory scope.
  - `422 VALIDATION_ERROR` when `images` is missing, empty, or malformed.
- **Storage & Database Consistency**:
  - Validate the product and all files before writing bytes.
  - Write objects first, insert `product_reference_images` rows in the same transaction, then commit.
  - If the database commit fails, delete every object written for that request. If a later storage write fails, delete earlier objects from that request.
  - Return success only after both storage and database changes succeed.
- **Proposed Response Structure and Status Code (`201 Created`)**:
  - `data.product_id` (`UUID`)
  - `data.uploaded_count` (`int`)
  - `data.images[]`: `{ reference_image_id, storage_key, image_type, content_type, size_bytes, width, height, sha256, image_url, created_at }`
  - `image_url` is a time-limited signed URL (`/api/v1/storage/...` for local storage; provider-issued URL for Supabase).
  - Full JSON example is recorded in `docs/shared/API_CONTRACT.md` Section 5.6.

---

## 4. BE-10 Storage Alignment (`STG-01`)

### 4.1 Existing Modules Audited (Untouched)

- `backend/app/services/inspections/upload_validator.py`
- `backend/app/services/storage/base.py`
- `backend/app/services/storage/local_storage.py`
- `backend/app/services/storage/supabase_storage.py`
- `backend/app/services/storage/__init__.py`
- `backend/tests/unit/test_storage_and_upload.py`

### 4.2 Verified Existing Behavior

1. **Upload Validation**: Streams in `1 MiB` chunks up to `max_size_bytes + 1`; rejects oversized files with `413 FILE_TOO_LARGE`, empty files/corrupt/truncated data with `400 MALFORMED_IMAGE`, unsafe filenames/MIME/extension mismatches with `400 INVALID_FILE_TYPE`, decompression bombs above `40,000,000` pixels, and preserves original bytes.
2. **Storage Keys**: `validate_storage_key` rejects traversal, absolute paths, backslashes, drive letters, null bytes, and over-512-byte keys; `build_storage_key` generates UUID-based keys.
3. **Local Storage**: Root-confined path resolution, atomic temp-file writes with `os.replace`, HMAC-SHA256 signed URLs with expiry, signature verification helper, and path-redacted errors.
4. **Supabase Storage**: Lazy client creation, upload/download/delete/list/signed-URL wrappers with masked error messages. Tested only against a mocked client; live integration is not verified.

### 4.3 Proposed Local Signed-Storage Route

- **Route**: `GET /api/v1/storage/{storage_key:path}`
- **Approval Status**: **`PENDING_APPROVAL`** where frontend/API behavior requires agreement (Developer 1 — Shoaib Pathan + Developer 2 — Frontend Developer). *(Corrected from legacy `Developer 2 + Developer 3` naming.)*
- **Requirements**:
  - Serve locally stored objects only after signed URL verification.
  - Validate `expires` and `signature` securely; reject expired or invalid signatures with `403 FORBIDDEN`.
  - Validate the storage key against traversal; reject invalid keys with `400 VALIDATION_ERROR`.
  - Return `404 RESOURCE_NOT_FOUND` when the signed key is valid but the object is absent.
  - Prevent path traversal and unauthorized file access.
  - Never expose local filesystem paths in headers, errors, or logs.
  - Stream bytes with safe `Content-Type` and `Cache-Control: private, max-age=<remaining-seconds>`.
  - Keep the Supabase storage implementation separate; do not claim live Supabase verification without actual credentials and successful integration testing.

### 4.4 Required Backend Wiring (Not Implemented by This Task)

1. Expose `StorageDep = Annotated[StorageBackend, Depends(get_storage_backend)]` in `backend/app/api/deps.py`.
2. Register the local signed-storage handler in the API router.
3. Call `reset_storage_backend()` during application shutdown in `backend/app/main.py` alongside `reset_engine()`.
4. Wrap blocking storage operations (`put_bytes`, `delete`, `get_signed_url`, `get_bytes`) with `starlette.concurrency.run_in_threadpool` when called from `async def` endpoints.
5. Clean up uploaded files if the associated database transaction fails.

### 4.5 Supabase Live Integration Gaps

1. Provision a private bucket matching `SUPABASE_STORAGE_BUCKET` and configure real credentials outside version control.
2. Verify `create_signed_url` return URL format against live `storage3`.
3. Verify `remove` and `list` behavior for nested prefixes against the live provider.
4. Refine `get_bytes` exception mapping to distinguish not-found errors from auth/network errors while keeping messages redacted.
5. Add an opt-in live storage smoke test (`@pytest.mark.supabase`) skipped when unconfigured.

---

## 5. BE-08 Readiness Audit

### 5.1 Existing Code Inspection Result

Inspected backend files (not modified): `app/models/product.py`, `app/models/batch.py`, `app/models/inspection.py`, `app/api/deps.py`, `app/api/v1/router.py`, `app/main.py`, `app/core/config.py`, `app/db/seed.py`, `app/services/storage/*`, `app/services/inspections/upload_validator.py`, and backend tests.

| Readiness Check | Result | Evidence / Missing Prerequisite |
| :--- | :--- | :--- |
| Product model and schema readiness | **Partial** | `Product` and `ProductReferenceImage` ORM models exist in `app/models/product.py` with UUID PKs, unique `(factory_id, product_code)`, partial unique index for null factory, and `reference_profile_status`; no Pydantic product schemas exist yet. |
| Product CRUD architecture | **Not ready** | `app/schemas/product.py`, `app/repositories/product_repo.py`, `app/services/products/service.py`, and `app/api/v1/endpoints/products.py` do not exist; `api/v1/router.py` is empty. |
| UUID and factory context handling | **Not ready** | Models use `UUID` primary keys and `Deps` has `DBSession`/`PaginationDep`/`RequestIdDep`; no `CurrentContext` dependency and no factory-scoping helper exist. |
| Reference image upload architecture | **Partial** | `upload_validator.py` and storage adapters exist; no reference-image endpoint or service exists; multipart field `images` is proposed (`PENDING_APPROVAL — Dev 2 (Frontend Developer)`). |
| Storage dependency readiness | **Partial** | `create_storage_backend`, `get_storage_backend`, and `reset_storage_backend` exist in `app/services/storage/__init__.py`; `StorageDep` is absent from `app/api/deps.py`; `reset_storage_backend()` is not called from `app/main.py` lifespan shutdown. |
| Local signed URL handling | **Partial** | `LocalStorageBackend.get_signed_url` and `verify_signed_url_signature` exist; no `GET /api/v1/storage/{storage_key:path}` route exists to serve local signed URLs. |
| Transaction rollback and storage cleanup | **Not ready** | No product/reference-image service exists yet; cleanup pattern is documented only. Must implement transaction failure cleanup and `run_in_threadpool` around blocking storage calls. |
| Existing upload validation | **Ready (unchanged)** | `upload_validator.py` enforces JPEG/PNG/WebP MIME/extension/decode rules, `MAX_UPLOAD_SIZE_MB` default 10 MB, pixel bomb guard, safe filenames, and preserves original bytes; covered by unit/security tests. |
| Test coverage | **Partial** | Pre-existing storage/upload unit tests cover validation and adapters; no product CRUD, reference-image endpoint, factory scoping, or local storage route tests exist. |
| PostgreSQL integration blockers | **Resolved (`BLK-005`)** | PostgreSQL `16.16` (`postgresql-x64-16`) running locally on `127.0.0.1:5432` with `manufacturing_inspection` and `manufacturing_inspection_test`; `alembic upgrade head` (`0001_initial_schema`) and `45/45` pytest tests verified on 2026-12-18 (previously `Blocked` before installation). |

### 5.2 Execution Status Update (2026-12-18)

Per the backend completion authorization, **backend implementation of the `v1.1-PROPOSED (Rev 2)` baseline (`BE-08`–`BE-22`) is now implemented and tested against live PostgreSQL `16.16` (`60/60` pytest pass)** while keeping **all Developer 2 (Frontend Developer) sign-offs explicitly `PENDING_APPROVAL`** in [TEAM_APPROVAL_DEV2.md](TEAM_APPROVAL_DEV2.md) and leaving AI/ML model behavior (`OQ-07`/`OQ-08`) marked for later technical verification. Both `backend/` implementations (`BE-08` products & `REF-01` `images`, `BE-09` batches, `STG-01` local signed storage, `BE-11`–`BE-22` workflow/scoring/review/analytics/reports/security) are live in code behind configurable/extensible boundaries.

---

## 6. Team Sign-Off Checklist (Two-Developer Team)

> **Sign-Off Sheets**: See [TEAM_APPROVAL_DEV1.md](TEAM_APPROVAL_DEV1.md), [TEAM_APPROVAL_DEV2.md](TEAM_APPROVAL_DEV2.md), and [TEAM_APPROVAL_TRACKER.md](TEAM_APPROVAL_TRACKER.md). For `OQ-07` and `OQ-08`, Developer 1 approves the proposed backend integration contract only; actual model implementation/behavior requires later technical verification and is **not tested or validated**.

| Question | Required Approvers | Decision Choice (`[ ]` Select) | Approved By & Date |
| :--- | :--- | :--- | :--- |
| `OQ-01` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` MVP Demo Mode (`AUTH_MODE=demo`) + `CurrentContext` dep / `[ ]` Add `/api/v1/auth/*` | *Pending* |
| `OQ-02` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` `GET` & `POST /api/v1/batches` only / `[ ]` Add `GET` & `PATCH /api/v1/batches/{batch_id}` | *Pending* |
| `OQ-03` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` Defer line/machine/camera routes post-MVP / `[ ]` Add read-only lookups | *Pending* |
| `OQ-04` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` Approve `report_type` + `inspection_id`/`filters` + signed `download_url` (no list) | *Pending* |
| `OQ-05` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` Approve proposed `/dashboard/overview` JSON schema | *Pending* |
| `OQ-06` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` Approve proposed `/analytics/defects` query & JSON schema | *Pending* |
| `OQ-07` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` Approve proposed `/settings/quality-rules` `rules` JSONB backend contract *(model behavior unverified)* | *Pending* |
| `OQ-08` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` Approve dual-model `model_summary` backend contract (`models.known_defect` & `models.unknown_anomaly`; *model behavior unverified*) | *Pending* |
| `REF-01` | Dev 2 (Frontend) | `[ ]` Approve reference-image multipart field `images` & `201 Created` response | *Pending* |
| `STG-01` | Dev 1 (Shoaib), Dev 2 (Frontend) | `[ ]` Approve local signed-storage route `GET /api/v1/storage/{storage_key:path}` | *Pending* |
