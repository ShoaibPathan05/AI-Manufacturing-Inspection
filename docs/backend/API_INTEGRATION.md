# Backend Integration Specification & Frontend API Reference

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead; coordinated with Developer 2 — Frontend Developer)  
> **Implementation Status**: `BACKEND IMPLEMENTED & POSTGRESQL/HTTP TESTED` (`76 passed, 1 warning in 123.56s` on `manufacturing_inspection_test`; Alembic head `0006_video_inspection_tables`; `31` application tables + `alembic_version`; OpenAPI exported at `backend/openapi.json`, `53` paths / `167` schemas)  
> **Frontend Approval Status**: `PENDING_APPROVAL` — Implemented from the `v1.1-PROPOSED (Rev 2)` + `v1.3-IMPL` baseline; **Developer 2 (Frontend Developer) formal contract sign-off in [../shared/TEAM_APPROVAL_DEV2.md](../shared/TEAM_APPROVAL_DEV2.md) is still pending (not fabricated)**.  
> **Canonical Contract**: [../shared/API_CONTRACT.md](../shared/API_CONTRACT.md)

---

## 1. Integration Scope

This document defines the exact API & integration interface between:
1. **Frontend (`frontend/`, Developer 2 — Frontend Developer) ↔ Backend (`backend/`, Developer 1 — Shoaib Pathan)** over HTTP/REST (`/api/v1`, plus `GET /health`).
2. **Backend ↔ AI/ML Module (`ai-model/`, coordinated by Developer 1 — Shoaib Pathan)** through modular Python adapters in `backend/app/integrations/ai_model/`. *(There is no separate third AI/ML developer; live `ai-model/` weights/pipelines are not installed yet and require later technical verification.)*

---

## 2. Frontend Setup, Auth Mode & Conventions

### Server & OpenAPI Artifacts
- **Local Server**: `uvicorn app.main:app --reload --host 0.0.0.0 --port 8000` (inside `backend/`)
- **Base API Prefix**: `http://localhost:8000/api/v1`
- **Health Endpoint**: `GET http://localhost:8000/health`
- **Interactive Docs**: `http://localhost:8000/docs` (Swagger UI), `http://localhost:8000/redoc`
- **Machine-Readable OpenAPI Schema**: `http://localhost:8000/openapi.json` and static snapshot [../../backend/openapi.json](../../backend/openapi.json) (`53` paths, `167` component schemas, `298,665` bytes). Current endpoint reference: [../API_DOCUMENTATION.md](../API_DOCUMENTATION.md)
- **CORS Default (`backend/.env.example`)**: `http://localhost:5173,http://127.0.0.1:5173`

### Authentication Mode (`OQ-01` — Implemented Demo Default + Extensible JWT)
- **`AUTH_MODE=demo` (Default)**: No login screen or `Authorization` header is required during hackathon demo development. Every request resolves seeded `CurrentContext(factory_id=11111111-1111-4111-8111-111111111111, user_id=22222222-2222-4222-8222-222222222222, role="admin", is_demo=true)`.
- **Demo Mode Limitation**: Do **NOT** represent `AUTH_MODE=demo` as production security. Frontend should display a clear `"Demo Mode"` badge. Current implementation exposes `/api/v1/auth/me`, `/api/v1/auth/roles`, and `/api/v1/auth/token`; `POST /api/v1/auth/register`, `/api/v1/auth/login`, and `/api/v1/auth/logout` intentionally return `404` in demo mode.
- **`AUTH_MODE=jwt` / `supabase_jwt`**: Local JWT mode verified: register/login/logout work; requires `Authorization: Bearer <HS256_JWT>` containing claims `sub` (UUID user ID), `factory_id` (UUID), `role` (`admin|supervisor|operator|inspector`), and `exp`. Missing/invalid/revoked tokens return `401 UNAUTHORIZED`; insufficient role returns `403 FORBIDDEN`. `supabase_jwt` claims resolution is code-only and unverified live.

### Response Envelopes & Error Format
- **Success Envelope**:
  `{ "data": <payload>, "meta": { "request_id": "<str>", "pagination"?: { "page", "page_size", "total", "total_pages" } } }`
- **Error Envelope**:
  `{ "error": { "code": "<str>", "message": "<str>", "details"?: <any> }, "request_id": "<str>" }`
- **Types**: All IDs are RFC 4122 UUID strings; all JSON keys are `snake_case`; all timestamps are ISO 8601 UTC (`...Z`).

### Canonical Enums
- `InspectionStatus`: `"queued" | "processing" | "completed" | "failed"`
- `Decision`: `"PASS" | "FAIL" | "MANUAL_REVIEW"` (owned exclusively by Backend)
- `ReviewState`: `"pending" | "confirmed" | "rejected" | "corrected"`
- `ReviewAction`: `"confirm_defect" | "false_positive" | "correct_defect_type" | "change_severity" | "accept_with_reason"`
- `Severity`: `"low" | "medium" | "high" | "critical"`
- `DefectSource`: `"known_model" | "anomaly_model" | "human_review"`
- `ReferenceProfileStatus`: `"not_ready" | "building" | "ready" | "failed"`
- `InspectionSource`: `"upload" | "webcam" | "ip_camera"` (`ip_camera` returns `400 UNSUPPORTED_CAMERA_SOURCE` unless live camera hardware/stream ingestion is wired)
- `bbox`: `{ "x": float, "y": float, "width": float, "height": float }` normalized `0.0–1.0`, or `null`

---

## 3. Complete Implemented Endpoint Reference & Examples

> **Approval Discipline**: Endpoints implementing `OQ-01`–`OQ-08`, `REF-01`, and `STG-01` match `docs/shared/API_CONTRACT.md` `v1.1-PROPOSED (Rev 2)` and await Dev 2 confirmation. Two compatible backend additions (`DELETE /api/v1/products/{product_id}` and `GET /api/v1/inspections/{inspection_id}/reviews`) are also documented for Dev 2 visibility.

### 3.1 System Health — `GET /health`
- **Response (`200 OK`)**:
```json
{
  "data": {
    "status": "ok",
    "service": "AI Manufacturing Quality Inspection System",
    "version": "0.1.0",
    "environment": "development",
    "api_v1_prefix": "/api/v1",
    "database": { "status": "connected", "detail": null },
    "models": { "status": "not_ready", "yolo": "unavailable", "patchcore": "unavailable" }
  },
  "meta": { "request_id": "req-abc123" }
}
```

### 3.2 Products & Reference Images

**Supported Product Families & Profile Criteria (`ai-model/configs/product_families.yaml`)**:
Products may optionally declare `category` or `inspection_criteria` keys for multi-product model resolution:
- Supported families: `metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging` (extensible).
- Optional `inspection_criteria` keys: `product_family`, `product_profile`, `camera_view`, `lighting_profile`, `camera_calibration` (`{ calibrated: true, mm_per_px: float }`), `quality_rules` (product-specific overrides merged over factory rules).

- **`GET /api/v1/products`** — Query: `page=1`, `page_size=20`, `search`, `category`, `active`, `reference_profile_status` (`200 OK`, paginated).
- **`POST /api/v1/products`** (`201 Created` / `409 CONFLICT` / `403` if operator role):
  - **Request**:
    ```json
    {
      "product_code": "PLATE-100",
      "name": "Steel Inspection Plate",
      "category": "sheet_metal",
      "description": "Cold rolled 304 steel plate",
      "inspection_criteria": { "surface_spec": "ISO-clean" },
      "active": true
    }
    ```
  - **Response (`201 Created`)**:
    ```json
    {
      "data": {
        "product_id": "UUID",
        "factory_id": "11111111-1111-4111-8111-111111111111",
        "product_code": "PLATE-100",
        "name": "Steel Inspection Plate",
        "category": "sheet_metal",
        "description": "Cold rolled 304 steel plate",
        "inspection_criteria": { "surface_spec": "ISO-clean" },
        "reference_profile_status": "not_ready",
        "reference_image_count": 0,
        "active": true,
        "created_at": "2026-12-18T14:00:00Z",
        "updated_at": "2026-12-18T14:00:00Z"
      },
      "meta": { "request_id": "req-..." }
    }
    ```
- **`GET /api/v1/products/{product_id}`** (`200 OK` / `404`): Returns `ProductDetailOut` with `reference_images[]` containing signed `image_url` values.
- **`PATCH /api/v1/products/{product_id}`** (`200 OK` / `404` / `409`): Partial JSON update.
- **`DELETE /api/v1/products/{product_id}`** *(Compatible Backend Addition)* (`200 OK` / `404` / `409` if batches or inspections reference the product): Returns `{ "data": { "deleted": true, "product_id": "UUID" }, "meta": ... }`.
- **`POST /api/v1/products/{product_id}/reference-images`** (`REF-01` — `PENDING_APPROVAL` by Dev 2):
  - **Multipart fields**: `images` (repeatable JPEG/PNG/WebP file(s), max `10` MB/file), optional `image_type` (`"normal"` default | `"reference"`). Atomic all-or-nothing validation and rollback cleanup. Note: `reference_profile_status` stays `"not_ready"` on upload alone until a PatchCore memory bank is built.
  - **Response (`201 Created`)**:
    ```json
    {
      "data": {
        "product_id": "UUID",
        "uploaded_count": 2,
        "reference_profile_status": "not_ready",
        "images": [
          {
            "reference_image_id": "UUID",
            "storage_key": "products/.../uuid.png",
            "image_type": "normal",
            "content_type": "image/png",
            "size_bytes": 12450,
            "width": 1280,
            "height": 720,
            "sha256": "...",
            "image_url": "/api/v1/storage/products/.../uuid.png?expires=...&signature=...",
            "created_at": "2026-12-18T14:01:00Z"
          }
        ]
      },
      "meta": { "request_id": "req-..." }
    }
    ```

### 3.3 Batches (`OQ-02` & `OQ-03`)
- **`GET /api/v1/batches`** — Query: `page`, `page_size`, `product_id`, `production_line_id`, `status`, `date_from`, `date_to`, `search`.
- **`POST /api/v1/batches`** (`201 Created` / `404` unknown `product_id` or `production_line_id` / `409` duplicate `batch_code`):
  - **Request**:
    ```json
    {
      "product_id": "UUID",
      "batch_code": "BATCH-2026-01",
      "production_line_id": null,
      "planned_quantity": 50,
      "status": "active"
    }
    ```
  - *(No `GET/PATCH /api/v1/batches/{batch_id}` endpoints exist per `OQ-02`.)*

### 3.4 Inspections (`POST` Async Queue, History & Detail)
- **`POST /api/v1/inspections`** (`202 Accepted` / `400` / `404` / `413` / `422` / `429`):
  - **Multipart (`multipart/form-data`)**: required `product_id` (`UUID`), `image` (binary image file); optional `batch_id`, `serial_number`, `barcode_value`, `production_line_id`, `camera_id`, `captured_at`, `source` (`upload`|`webcam`), `operator_note`.
  - **Response (`202 Accepted`)**:
    ```json
    {
      "data": {
        "inspection_id": "UUID",
        "status": "queued",
        "status_url": "/api/v1/inspections/{inspection_id}"
      },
      "meta": { "request_id": "req-..." }
    }
    ```
- **`GET /api/v1/inspections`** (`200 OK`, paginated) — Query: `page`, `page_size`, `date_from`, `date_to`, `product_id`, `batch_id`, `production_line_id`, `decision`, `status`, `defect_type`, `review_state`, `serial_number`, `search`.
- **`GET /api/v1/inspections/{inspection_id}`** (`200 OK` / `404`):
  - Poll until `data.status` is `"completed"` or `"failed"`.
  - Includes `defects[]` (`confidence` for YOLO vs `anomaly_score` for PatchCore, normalized `0..1` `bbox`, `affected_area_px`, `affected_area_ratio`, `affected_area_mm2` = `null` without calibration), `model_summary` (`OQ-08` top-level + nested `models.known_defect` & `models.unknown_anomaly`), `score_breakdown`, `image_url`, and `review_state`.

### 3.5 Human-in-the-Loop Review
- **`POST /api/v1/inspections/{inspection_id}/review`** (`200 OK` / `400` / `403` if operator role / `404` / `422`):
  - **Request**:
    ```json
    {
      "action": "correct_defect_type",
      "defect_id": "UUID-or-null",
      "corrected_defect_type": "oil_stain",
      "reason": "Verified visually during QC inspection"
    }
    ```
  - Preserves raw AI `defects` and `model_runs` untouched; appends `inspection_reviews` + `feedback_dataset_items` (`included_in_training: false`).
- **`GET /api/v1/inspections/{inspection_id}/reviews`** *(Compatible Backend Addition)* (`200 OK` / `404`): Returns chronological list of immutable review audit entries for `inspection_id`.
- **`GET /api/v1/feedback-dataset`** *(Compatible Backend Addition — Admin/Supervisor)* (`200 OK`, paginated): Lists reviewed `FeedbackDatasetItem` records queued for offline curated training (`included_in_training: false`; query filters: `label_status`, `included_in_training`). Human reviews never auto-retrain or mutate live weights.

### 3.6 Quality Rules Settings (`OQ-07`)
- **`GET /api/v1/settings/quality-rules`** (`200 OK`): Returns `{ id, version, active_from, created_by, rules }` (returns demo defaults when no factory override row exists yet).
- **`PATCH /api/v1/settings/quality-rules`** (`200 OK` / `403` / `422`): Requires `admin` or `supervisor`; creates a new immutable `QualityRuleVersion` (`v2`, `v3`, ...) and never alters historical inspection snapshots.

### 3.7 Root Cause & Predictive Quality
- **`GET /api/v1/inspections/{inspection_id}/root-cause`** (`200 OK` / `404`): Returns `status: "available"` with ranked `possible_contributing_factors[]` when sensor telemetry or sufficient cohort baseline exists, or `status: "insufficient_data"` with explicit `missing_data[]` (never synthesizes fake telemetry).
- **`GET /api/v1/analytics/predictive-quality`** (`200 OK`) — Query: `product_id`, `production_line_id`, `forecast_window_days` (`1–90`): Returns statistical rolling trend (`status: "available"`) only when `>= 10` completed inspections exist across `>= 3` distinct UTC days; otherwise `status: "insufficient_data"`.

### 3.8 Dashboard Overview & Defect Analytics (`OQ-05` & `OQ-06`)
- **`GET /api/v1/dashboard/overview`** (`200 OK`): Returns `kpis`, `recent_inspections`, `defect_distribution`, `batch_trend`, and `line_camera_summary` (with accurate `0`/`0.0`/`null`/`[]` on empty DB).
- **`GET /api/v1/analytics/defects`** (`200 OK`) — Query: `date_from`, `date_to`, `product_id`, `batch_id`, `production_line_id`, `granularity` (`day`|`week`): Returns `summary`, `defect_trend`, `pass_fail_trend`, `common_categories`, `severity_distribution`, `batch_comparisons`, and `line_comparisons`.

### 3.9 Reports (`OQ-04`)
- **`POST /api/v1/reports`** (`202 Accepted` / `400` / `404` / `422` / `429`):
  - Single inspection: `{ "report_type": "inspection", "inspection_id": "UUID" }`
  - Filtered summary: `{ "report_type": "summary", "filters": { "product_id": null, "batch_id": null, "decision": "FAIL" } }`
- **`GET /api/v1/reports/{report_id}`** (`200 OK` / `404`): Returns `status` (`queued|processing|completed|failed`) and signed `download_url` when `completed` (`null` otherwise). Fetching `download_url` streams `application/pdf` bytes (`%PDF-`).

### 3.10 Local Signed Media Retrieval (`STG-01`)
- **`GET /api/v1/storage/{storage_key:path}?expires=...&signature=...`** (`200 OK` / `400` invalid key / `403` invalid or expired signature / `404` missing or local backend disabled): Streams stored PNG/JPEG/WebP/PDF bytes directly for `<img src>` and PDF links in local dev (`STORAGE_BACKEND=local`).

### 3.11 Public Dataset Coverage & Demo Fixtures (`PUBLIC_DATASETS_ONLY_DEMO`)
- **`GET /api/v1/product-families`** (`200 OK`): Returns all 6 configured product families, audited dataset licenses, and current coverage/readiness. Current verified readiness: `electronic_pcbs=LIMITED` (4 approved VisA PCB PatchCore banks), `plastic_products=PROXY_ONLY` (4 approved BTAD/VisA-capsule proxy banks), remaining 4 families `INSUFFICIENT_REFERENCE_DATA`; no family `READY`.
- **`GET /api/v1/demo/samples`** (`200 OK` / `422` invalid family) & **`GET /api/v1/demo/samples/{sample_id}/image`** (`200 OK` / `404`): Returns explicitly labeled in-memory synthetic demonstration PNG fixtures for all 6 families (`sample_origin="synthetic_demo_fixture"`, `is_real_dataset=false`). No synthetic fixture is reported as a real dataset image or real model result.

---

## 4. Backend ↔ AI/ML Module Integration (`ai-model/`)

> **Strict Honesty Rule**: `backend/app/integrations/ai_model/` reuses the multi-product package in `ai-model/src/ai_model/` (`product_profiles.py`, `taxonomy.py`, `registry.py`, `yolo/onnx_runner.py`, `patchcore/{backbone_onnx,memory_bank}.py`), EXIF/RGB preprocessing, pixel vs calibrated `mm²` measurement (`affected_area_mm2=null` without calibration), and signed evidence output (`{inspection_id}/yolo_annotated.jpg` & `{inspection_id}/patchcore_anomaly_map.png` in `inspection-evidence`). Real local CPU artifacts are verified: pretrained COCO `yolo26s.pt`/`yolo26s.onnx` (general object detector, **not** a defect model), `WideResNet50-2` layer2+3 ONNX extractor, and **8 approved profile-isolated PatchCore memory banks** (`btad_01`–`03`, `visa_capsules`, `visa_pcb1`–`4`). No defect-specific YOLO checkpoint exists, and **no family is `READY`**; unconfigured/incompatible profiles still resolve to `"unavailable"` and `MANUAL_REVIEW` without borrowing unrelated models.

### Multi-Bucket Storage Mapping (`local` & `supabase`)
- `inspection-images` -> `{factory_id}/{product_id}/{batch_id_or_unassigned}/{inspection_id}/original{ext}`
- `reference-images` -> `{factory_id}/{product_id}/{reference_id}/image{ext}`
- `inspection-evidence` -> `{inspection_id}/yolo_annotated.jpg`, `{inspection_id}/patchcore_anomaly_map.png`
- `inspection-reports` -> `{inspection_id}/report.pdf` *(or `summary/{factory_id}/{report_id}/report.pdf`)*
- Local development URLs resolve via `GET /api/v1/storage/{storage_key:path}?expires=...&signature=...`; production `STORAGE_BACKEND=supabase` routes each category to its private Supabase bucket and issues short-lived signed URLs from backend service-role credentials.

---

## 5. Additional Local-First & Inspection Endpoints (`v1.4-IMPL`)

All endpoints below use the standard `{ "data": ..., "meta": { "request_id": "..." } }` envelope and require `Authorization: Bearer <token>` when `AUTH_MODE=jwt` (or work automatically in `AUTH_MODE=demo`):

- **Authentication**:
  - `GET /api/v1/auth/me` — Returns current `user_id`, `factory_id`, `role`, `auth_mode`, `is_demo`, `name`, `email`.
  - `POST /api/v1/auth/token` — Issues a signed HS256 JWT for an active factory user (`{ "email": "..." }`) in `development`/`test`/`demo` mode.
- **Product Families**:
  - `GET /api/v1/product-families` — Lists all 6 product families (`metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging`) and honest coverage/readiness status.
  - `GET /api/v1/product-families/{family_id}` — Single product family detail and readiness.
- **Models & Datasets**:
  - `GET /api/v1/models` — Lists local pretrained artifacts (`YOLO26s` general COCO detector, `PatchCore WideResNet50-2` ONNX backbone), ONNX Runtime status, and registered manifests.
  - `GET /api/v1/models/readiness` — Per-family readiness (`READY`, `LIMITED`, `PROXY_ONLY`, `INSUFFICIENT_REFERENCE_DATA`, `MODEL_UNAVAILABLE`).
  - `GET /api/v1/datasets` — Lists approved public datasets (`VisA`, `BTAD`, `Plastic Shampoo Bottle`) with license, attribution, and local archive status.
- **Reports List & Administration**:
  - `GET /api/v1/reports` — Paginated list of generated inspection/summary reports (`report_type`, `status` filters).
  - `GET /api/v1/admin/system-health` — Non-secret system health and active configuration (`admin`/`supervisor`).
  - `GET /api/v1/admin/users` & `PATCH /api/v1/admin/users/{user_id}/role` — Factory user listing and role assignment (`admin` only).

---

## 6. Current External Dependencies & Verification Matrix

| Component / External Boundary | Status | Notes |
| :--- | :--- | :--- |
| Backend REST API (`53` OpenAPI paths, `167` schemas, `298,665` bytes), PostgreSQL `16.16`, Migrations (`0001`–`0006`), Local Storage, PDF Reports, Security, Tests (`76 passed, 1 warning`) | **VERIFIED** | Verified against `manufacturing_inspection_test` (`0006_video_inspection_tables (head)`; `31` application tables + `alembic_version`) + 12-step synthetic-fixture demo `run_public_demo_e2e.py` exit `0` |
| Local CPU ML Runtime (`YOLO26s` `.pt`/`.onnx`, `WideResNet50-2` ONNX extractor, 8 approved PatchCore banks) | **VERIFIED_LOCAL_CPU** | Real CPU inference report verifies both YOLO files load/run (`0` detections; COCO-80, not a defect model), feature `[784,384]` float32, and all 8 PatchCore banks checksum-match/run with valid heatmaps |
| Per-Family Readiness & Datasets (`VisA`, `BTAD`, `Plastic Shampoo Bottle`) | **MIXED / HONEST** | VisA (`CC BY 4.0`) and BTAD (`CC BY-SA 4.0`) archives/splits verified (`7,556` PatchCore images, `926` derived YOLO images); Plastic Shampoo Bottle `BLOCKED_CLOUDFLARE_GATED_DOWNLOAD`. Readiness: `electronic_pcbs=LIMITED`, `plastic_products=PROXY_ONLY`, other 4 `INSUFFICIENT_REFERENCE_DATA`; no family `READY`; `yolo_defect_ready=false` |
| Developer 2 (Frontend Developer) Sign-Off (`OQ-01`–`OQ-08`, `REF-01`, `STG-01`) | **`PENDING_APPROVAL`** | Frontend source is present under `frontend/`, but live browser E2E/build/test execution was not run in this verification; formal approval not fabricated |
| External Live Supabase Storage (`STORAGE_BACKEND=supabase`) | **DEFERRED** | Local filesystem storage (`STORAGE_BACKEND=local`) is active; see [FUTURE_SUPABASE_MIGRATION.md](../FUTURE_SUPABASE_MIGRATION.md) |

---

## 7. Current Auth and Governance API Additions

The current generated OpenAPI (`53` paths, `167` schemas) includes these route groups in addition to the `/api/v1` domain routes above. Full endpoint reference: [API_DOCUMENTATION.md](../API_DOCUMENTATION.md).

- Auth/RBAC: `GET /api/v1/auth/me`, `GET /api/v1/auth/roles`, `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/token`
- Users/Admin: `GET /api/v1/admin/system-health`, `/api/v1/admin/users`, `/api/v1/admin/users/{user_id}/role`, `/api/v1/admin/audit-logs`, `/api/v1/admin/config`, `/api/v1/admin/models/availability`, `POST /api/v1/admin/registries/sync`
- Models/Datasets: `GET /api/v1/models`, `/api/v1/models/health`, `/api/v1/models/readiness`, `/api/v1/models/versions`, `/api/v1/models/profiles/status`, `/api/v1/datasets`, `/api/v1/datasets/provenance`, `/api/v1/datasets/category-coverage`, `/api/v1/datasets/{dataset_key}`
- Product families/reports: `GET /api/v1/product-families`, `/api/v1/product-families/{family_id}`, `/api/v1/product-families/{family_id}/readiness`, and `GET /api/v1/reports`

**Real vs mock disclosure**: Backend verification uses real local PostgreSQL `16.16` and FastAPI `TestClient`; real CPU inference is recorded separately in `ai-model/reports/real_inference_verification.json`; the 12-step demo uses explicitly labeled synthetic fixtures and test doubles. No browser E2E or live Supabase check was executed.
