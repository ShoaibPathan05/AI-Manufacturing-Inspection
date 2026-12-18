# Shared API Contract (`v1`)

> **Status**: `CONTRACT v1.0` (confirmed baseline derived strictly from `Updated_Backend_Developer_Specification.pdf` and `Updated_Frontend_Developer_Specification.pdf`) + `CONTRACT v1.1-PROPOSED` (proposed MVP decisions, reference-images multipart schema, and local-storage route added 2026-12-18; **not team-approved** — see [OPEN_QUESTIONS_DECISIONS.md](OPEN_QUESTIONS_DECISIONS.md))  
> **Owners**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Coordination) & Developer 2 — Frontend Developer (`frontend/`)  
> **Core Rule**: The frontend and backend are two implementations of one contract. Never rename route paths, request fields, response fields, enum values, decision rules, or identifier meanings independently.
>
> **Approval Rule**: Sections and rows marked `PROPOSED — PENDING_APPROVAL` are decision proposals only. They do not override the confirmed `v1.0` baseline and must not be treated as approved contract commitments until the named developers sign off.

---

## 1. Base Path & Transport Conventions

- **Base Path**: `/api/v1` (exception: `GET /health` at service root)
- **JSON Endpoints**: `Content-Type: application/json`
- **File Upload Endpoints**: `Content-Type: multipart/form-data` (browser/client sets boundary automatically)
- **Field Naming**: `snake_case` across all JSON request/response payloads and query parameters
- **Primary Keys & IDs**: All database primary keys are **UUIDs** serialized as strings (`uuid.UUID` / RFC 4122).
  - `product_id` (UUID) vs `product_code` (human-readable string, unique within factory/tenant)
  - `batch_id` (UUID) vs `batch_code` (human-readable string, unique within factory/tenant)
  - `inspection_id` (UUID) vs optional unit `serial_number` / `barcode_value` (never treat serial number as batch number)
- **Timestamp Format**: ISO 8601 UTC strings (e.g., `2026-12-18T14:16:04Z`). Backend stores/emits UTC; frontend converts to user local timezone for display.
- **Request Correlation**: Every request/response includes a `request_id` in `meta.request_id` (or top-level `request_id` on errors) for tracing and support.

---

## 2. Standard Response & Error Envelopes

### Success Envelope
All successful JSON responses under `/api/v1` wrap payload data in:
```json
{
  "data": {},
  "meta": {
    "request_id": "req-uuid-or-string",
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total": 42,
      "total_pages": 3
    }
  }
}
```
- `meta` is optional on non-paginated endpoints, though `meta.request_id` should be included consistently.
- List endpoints accept `page` (default `1`), `page_size` (default `20`, max `100`), and documented filters, and return `meta.pagination`.

### Error Envelope
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description without exposing internals",
    "details": {}
  },
  "request_id": "req-uuid-or-string"
}
```
- Never expose stack traces, secrets, local filesystem paths, or raw provider errors.

### Standard HTTP Status Codes
| Code | Meaning |
| :--- | :--- |
| `200` | Read or update succeeded |
| `201` | Resource created |
| `202` | Accepted asynchronous inspection job |
| `400` | Invalid input / malformed request / unsupported image |
| `401` | Unauthenticated |
| `403` | Forbidden (insufficient role or cross-factory access) |
| `404` | Missing resource |
| `409` | Conflict (e.g., duplicate `product_code` or `batch_code` within factory) |
| `413` | File too large (exceeds configured upload limit) |
| `422` | Pydantic / request schema validation error |
| `500` | Unexpected server error |

---

## 3. Canonical Enums & Conventions

| Enum | Allowed Values | Notes |
| :--- | :--- | :--- |
| `InspectionStatus` | `queued`, `processing`, `completed`, `failed` | Lifecycle of inspection execution |
| `Decision` | `PASS`, `FAIL`, `MANUAL_REVIEW` | Owned exclusively by Backend deterministic rule engine |
| `ReviewState` | `pending`, `confirmed`, `rejected`, `corrected` | Human-in-the-loop review status |
| `ReviewAction` | `confirm_defect`, `false_positive`, `correct_defect_type`, `change_severity`, `accept_with_reason` | Submitted via review endpoint |
| `Severity` | `low`, `medium`, `high`, `critical` | Rule-driven defect severity |
| `DefectSource` | `known_model`, `anomaly_model`, `human_review` | Origin of defect record |
| `ReferenceProfileStatus` | `not_ready`, `building`, `ready`, `failed` | PatchCore reference-profile readiness |
| `InspectionSource` | `upload`, `webcam`, `ip_camera` | Image acquisition source |

### Metric Separation & Null Rules
- **Never** treat `confidence` (YOLO detection confidence), `anomaly_score` (PatchCore score), `quality_score` (`0–100` business-rule score), and `root_cause` confidence as interchangeable.
- Missing model outputs must remain `null`—never fabricate `0` for missing `confidence` or `anomaly_score`.
- `bbox` uses **normalized coordinates `0.0–1.0`** relative to image bounds: `{ "x": float, "y": float, "width": float, "height": float }`, or `null` when unavailable.
- `affected_area_mm2` **must be `null`** unless verified camera calibration / physical scale reference is present. Without calibration, return `affected_area_px` and `affected_area_ratio` only.
- Unknown anomalies from PatchCore/Anomalib must use `defect_type: "Unknown anomaly"` until a human classifies them.

---

## 4. Shared Endpoint Catalogue

### Health
- `GET /health` — Service health, readiness, and version.

### Dashboard
- `GET /api/v1/dashboard/overview` — KPI summary, recent inspections, defect distribution, and active line/camera summaries. *(See Section 5.8 `[PROPOSED OQ-05 — PENDING_APPROVAL]`.)*

### Products & Reference Images
- `GET /api/v1/products` — Paginated product profiles (`page`, `page_size`, filters).
- `POST /api/v1/products` — Create product type / inspection profile (`201`).
- `GET /api/v1/products/{product_id}` — Product profile detail (`200` / `404`).
- `PATCH /api/v1/products/{product_id}` — Update product profile (`200` / `404`).
- `DELETE /api/v1/products/{product_id}` — Delete unused product profile (`200`, or `409 CONFLICT` when referenced by batches/inspections — compatible backend addition).
- `POST /api/v1/products/{product_id}/reference-images` — Upload normal/reference images for PatchCore baseline (`multipart/form-data`). **`PROPOSED — PENDING_APPROVAL`**: multipart field name is `images`; see Section 5.6.

### Batches
- `GET /api/v1/batches` — List batches with product, date, and status filters (`page`, `page_size`).
- `POST /api/v1/batches` — Create batch linked to a product profile (`201`).
- **`PROPOSED — PENDING_APPROVAL`**: MVP keeps only the two routes above. Do not add `GET /api/v1/batches/{batch_id}` or `PATCH /api/v1/batches/{batch_id}` unless Dev 1 (Shoaib) + Dev 2 (Frontend Developer) explicitly amend this contract.

### Inspections
- `POST /api/v1/inspections` — Submit image for inspection (`multipart/form-data`) → returns `202 Accepted`.
- `GET /api/v1/inspections` — Paginated inspection history with filters (date, product, batch, line, decision, defect, review state).
- `GET /api/v1/inspections/{inspection_id}` — Inspection detail including defects, `model_summary`, quality score, decision, and review state.

### Human-in-the-Loop Review
- `POST /api/v1/inspections/{inspection_id}/review` — Submit human review (`confirm_defect`, `false_positive`, `correct_defect_type`, `change_severity`, `accept_with_reason`), preserving original AI outputs and audit history.
- `GET /api/v1/inspections/{inspection_id}/reviews` — List chronological review audit history for an inspection (compatible backend addition).

### Analytics, Root Cause & Predictive Quality
- `GET /api/v1/analytics/defects` — Defect trends, category counts, pass/fail trends, severity distribution, batch/line comparisons. *(See Section 5.9 `[PROPOSED OQ-06 — PENDING_APPROVAL]`.)*
- `GET /api/v1/analytics/predictive-quality` — Historical risk/trend forecast where data is sufficient; otherwise explicit `insufficient_data` state.
- `GET /api/v1/inspections/{inspection_id}/root-cause` — Ranked possible contributing factors (`possible cause`, never `confirmed cause` without human investigation) or `status='insufficient_data'`.

### Reports
- `POST /api/v1/reports` — Request generation of a PDF report (ReportLab).
- `GET /api/v1/reports/{report_id}` — Check report generation status and obtain download URL when ready.
- **`PROPOSED — PENDING_APPROVAL`**: request body uses `report_type` (`inspection` | `summary`), `inspection_id` for individual inspection reports, and `filters` for filtered/group reports; completed responses return a signed `download_url`. No report listing endpoint is added in MVP. See Section 5.7.

### Settings
- `GET /api/v1/settings/quality-rules` — Retrieve active quality rule configuration (thresholds, penalties, critical defect rules).
- `PATCH /api/v1/settings/quality-rules` — Authorized update of quality rules (creates versioned rule record + audit log).
- **`PROPOSED — PENDING_APPROVAL`**: exact `rules` JSONB keys are documented in Section 5.10.

### Local Storage Retrieval (Local Adapter Only)
- `GET /api/v1/storage/{storage_key:path}` — **`PROPOSED — PENDING_APPROVAL`** internal signed-media retrieval route used only when `STORAGE_BACKEND=local`. Requires valid `expires` and `signature` query parameters. See Section 5.11.

*(Camera/machine/sensor endpoints are advanced scope and must be documented here before implementation. Production-line, machine, and camera CRUD routes are deferred; see Section 8.)*

---

## 5. Detailed Endpoint Contracts

### 5.1 `POST /api/v1/inspections` (Upload & Queue)
- **Content-Type**: `multipart/form-data`
- **Required Fields**:
  - `product_id` (`UUID` string)
  - `image` (`file` — validated MIME type, extension, file size, and image decode)
- **Optional Fields**:
  - `batch_id` (`UUID` string)
  - `serial_number` (`string`)
  - `barcode_value` (`string`)
  - `production_line_id` (`UUID` string)
  - `camera_id` (`UUID` string)
  - `captured_at` (`string`, ISO 8601 UTC)
  - `source` (`upload` | `webcam` | `ip_camera`)
  - `operator_note` (`string`)
- **Success Response (`202 Accepted`)**:
```json
{
  "data": {
    "inspection_id": "UUID",
    "status": "queued",
    "status_url": "/api/v1/inspections/{id}"
  },
  "meta": {
    "request_id": "req-uuid"
  }
}
```
- `data.status` may be `"queued"` or `"processing"`. Frontend polls `GET /api/v1/inspections/{inspection_id}` until `completed` or `failed`.

### 5.2 `GET /api/v1/inspections/{inspection_id}` (Completed Result)
- **Success Response (`200 OK`) — Normative Shared Example**:
```json
{
  "data": {
    "inspection_id": "UUID",
    "product_id": "UUID",
    "batch_id": "UUID-or-null",
    "serial_number": null,
    "status": "completed",
    "decision": "MANUAL_REVIEW",
    "quality_score": 82.5,
    "quality_rule_version": "v1",
    "defects": [
      {
        "defect_id": "UUID",
        "defect_type": "Unknown anomaly",
        "source": "anomaly_model",
        "severity": "medium",
        "confidence": null,
        "anomaly_score": 0.74,
        "bbox": { "x": 0.21, "y": 0.18, "width": 0.16, "height": 0.12 },
        "affected_area_px": 1250,
        "affected_area_ratio": 0.018,
        "affected_area_mm2": null,
        "evidence_image_url": null,
        "heatmap_url": null
      }
    ],
    "model_summary": {
      "model_name": "PatchCore",
      "model_version": "configured-version",
      "inference_status": "success",
      "warnings": ["Physical area unavailable: camera calibration missing"]
    },
    "image_url": "https://storage.example/signed-url",
    "created_at": "2026-12-18T14:00:00Z",
    "completed_at": "2026-12-18T14:00:02Z",
    "review_state": "pending"
  },
  "meta": {
    "request_id": "req-example"
  }
}
```
- While `status` is `queued` or `processing`, `decision`, `quality_score`, and `completed_at` may be `null`, and `defects` is `[]`.
- *(Note `[PROPOSED OQ-08 — PENDING_APPROVAL (Dev 1 + Dev 2; Dev 1 approves backend integration contract, model behavior requires later technical verification)]`: For dual-model inspections running both YOLO and PatchCore, see Section 5.12 for the proposed `model_summary` structure keeping `known_defect` and `unknown_anomaly` outputs distinct while preserving the four top-level keys above.)*

### 5.3 Quality Decision & Score Rules (Backend Owned)
- Deterministic, explainable rule engine (never computed by Frontend or an LLM).
- Example baseline: start at `100` and subtract configured penalties per accepted defect with caps to prevent accidental double counting.
- Demo defaults (admin-configurable per factory via `quality_rule_versions`):
  - `PASS`: `quality_score >= 90` and no critical defect
  - `MANUAL_REVIEW`: `70 <= quality_score <= 89`, or any unresolved unknown anomaly, low model confidence, conflicting model outputs, or missing required evidence
  - `FAIL`: `quality_score < 70` or a critical defect is confirmed
- Store `quality_rule_version` on every inspection so historical decisions remain explainable after rules change.

### 5.4 Root Cause Response Fields (`GET /api/v1/inspections/{inspection_id}/root-cause`)
- When data is available, return ranked possible factors with:
  - `factor_type`, `factor_id` / `factor_name`, `observed_value`, `baseline_value`, `time_window`, `supporting_inspection_count`, `data_coverage`, `confidence_or_strength`, `explanation`, `recommended_check`
- Label clearly as `possible contributing factor` (never proven causation).
- When machine/sensor data is absent: return `status: "insufficient_data"` and explain which data is missing. Never synthesize sensor readings.

### 5.5 Predictive Quality Response Fields (`GET /api/v1/analytics/predictive-quality`)
- When history is sufficient, return:
  - `forecast_window`, `risk_level`, `predicted_defect_rate` (or risk score), `uncertainty` / bounds (when available), `training_data_range`, `sample_count`, `model_version`, `generated_at`, `warnings`
- When batches/history are insufficient, have gaps, or lack reliable labels: return `status: "insufficient_data"` rather than a confident prediction.

---

### 5.6 `POST /api/v1/products/{product_id}/reference-images` — Proposed Reference-Image Upload Contract

> **`PROPOSED — PENDING_APPROVAL`** — Approval owner: **Developer 2 (Frontend Developer)**. This section records the proposed multipart field decision and does not change existing upload-validation limits.

- **Content-Type**: `multipart/form-data`
- **Path Parameter**: `product_id` (`UUID` string, required)
- **Multipart Fields**:
  - `images` (`file`, required, repeatable): one or more image files in the same request. This is the proposed field name; it replaces the ambiguous single-file `image` assumption for this endpoint only.
  - `image_type` (`string`, optional, default `normal`): `normal` or `reference`, matching `product_reference_images.image_type`.
- **Accepted Formats**: JPEG (`.jpg`, `.jpeg`), PNG (`.png`), WebP (`.webp`), matching `ALLOWED_IMAGE_MIME_TYPES` and the existing upload validator.
- **Maximum File Size**: `MAX_UPLOAD_SIZE_MB` per file (default `10` MB), matching existing configuration. No limit is silently changed by this proposal.
- **Multiple-File Behavior**:
  - Every file is validated independently for MIME type, extension, decoded format, size, and image integrity.
  - The request is atomic: if any file fails validation, no file from that request is persisted and no `product_reference_images` row is committed.
  - Successful files are stored under UUID-based keys such as `products/<product_id>/<uuid>.<ext>`; client filenames never influence storage paths.
- **Validation Failure Behavior**:
  - `400` `INVALID_FILE_TYPE` or `MALFORMED_IMAGE` for unsafe filenames, unsupported MIME/extension, disguised content, corrupt or undecodable images.
  - `413` `FILE_TOO_LARGE` when any file exceeds the configured limit.
  - `404` `RESOURCE_NOT_FOUND` when `product_id` does not exist in the current factory scope.
  - `422` `VALIDATION_ERROR` when `images` is missing, empty, or malformed.
- **Storage & Database Consistency**:
  - Validate the product and all files before writing bytes.
  - Persist objects first, insert `product_reference_images` rows in the same database transaction, then commit.
  - If the database commit fails, delete every object written for that request. If a later storage write fails, delete earlier objects from the same request.
  - Never return a success response until both storage writes and database commit succeed.
- **Proposed Success Response (`201 Created`)**:
```json
{
  "data": {
    "product_id": "UUID",
    "uploaded_count": 2,
    "images": [
      {
        "reference_image_id": "UUID",
        "storage_key": "products/550e8400-e29b-41d4-a716-446655440000/7f1c2b3a-9d4e-4c5f-8a6b-1c2d3e4f5a6b.jpg",
        "image_type": "normal",
        "content_type": "image/jpeg",
        "size_bytes": 245760,
        "width": 1920,
        "height": 1080,
        "sha256": "hex-encoded-sha256",
        "image_url": "/api/v1/storage/products/...?expires=...&signature=...",
        "created_at": "2026-12-18T14:00:00Z"
      }
    ]
  },
  "meta": {
    "request_id": "req-example"
  }
}
```
- `image_url` is a time-limited signed URL. When `STORAGE_BACKEND=local`, it points to the proposed route in Section 5.11. When `STORAGE_BACKEND=supabase`, it is the provider-issued signed URL and is **not** served by the local route.
- This response shape is proposed; the status code is proposed as `201 Created` because the request creates one or more persisted reference-image resources.

### 5.7 `POST /api/v1/reports` & `GET /api/v1/reports/{report_id}` — Proposed Report Contract

> **`PROPOSED — PENDING_APPROVAL`** — Approval owner: **Developer 1 (Shoaib) + Developer 2 (Frontend Developer)**. No report listing endpoint is added in MVP.

- **`POST /api/v1/reports` Request Body**:
```json
{
  "report_type": "inspection",
  "inspection_id": "UUID-or-null",
  "filters": {
    "product_id": "UUID-or-null",
    "batch_id": "UUID-or-null",
    "production_line_id": "UUID-or-null",
    "decision": "PASS | FAIL | MANUAL_REVIEW | null",
    "date_from": "2026-12-01T00:00:00Z",
    "date_to": "2026-12-18T23:59:59Z"
  }
}
```
- `report_type` (`string`, required): `inspection` for a single inspection report; `summary` for a filtered/group report.
- `inspection_id` (`UUID` string, required when `report_type="inspection"`, otherwise `null`).
- `filters` (`object`, required when `report_type="summary"`, otherwise `null` or omitted). Normalized values are persisted in `reports.filters` JSONB.
- **`POST` Success Response (`202 Accepted`)**:
```json
{
  "data": {
    "report_id": "UUID",
    "status": "queued",
    "status_url": "/api/v1/reports/{report_id}"
  },
  "meta": {
    "request_id": "req-example"
  }
}
```
- **`GET /api/v1/reports/{report_id}` Success Response (`200 OK`)**:
```json
{
  "data": {
    "report_id": "UUID",
    "report_type": "inspection | summary",
    "status": "queued | processing | completed | failed",
    "filters": {},
    "error_message": null,
    "created_at": "2026-12-18T14:00:00Z",
    "completed_at": "2026-12-18T14:00:03Z",
    "download_url": "/api/v1/storage/reports/...?expires=...&signature=..."
  },
  "meta": {
    "request_id": "req-example"
  }
}
```
- `download_url` is a signed storage URL when `status="completed"`; otherwise `null`. No separate `/download` endpoint is proposed.
- **Errors**: `400` invalid `report_type`/`inspection_id`/`filters` combination; `404` unknown `inspection_id` or `report_id`; `422` schema validation failure.

### 5.8 `GET /api/v1/dashboard/overview` — Proposed Dashboard Response

> **`PROPOSED — PENDING_APPROVAL`** — Approval owner: **Developer 1 (Shoaib) + Developer 2 (Frontend Developer)**. Field names and types below are proposed contract keys, not yet team-approved.

```json
{
  "data": {
    "kpis": {
      "total_inspections": 0,
      "pass_count": 0,
      "fail_count": 0,
      "manual_review_count": 0,
      "pass_rate": 0.0,
      "fail_rate": 0.0,
      "defect_rate": 0.0,
      "average_quality_score": null
    },
    "recent_inspections": [
      {
        "inspection_id": "UUID",
        "product_id": "UUID",
        "product_name": "string",
        "batch_id": "UUID-or-null",
        "status": "completed",
        "decision": "PASS",
        "quality_score": 95.0,
        "defect_count": 0,
        "created_at": "2026-12-18T14:00:00Z"
      }
    ],
    "defect_distribution": [
      { "defect_type": "scratch", "count": 0, "percentage": 0.0 }
    ],
    "batch_trend": [
      {
        "batch_id": "UUID",
        "batch_code": "string",
        "total_inspections": 0,
        "pass_rate": 0.0,
        "average_quality_score": null
      }
    ],
    "line_camera_summary": {
      "active_lines": 0,
      "active_cameras": 0,
      "lines": [
        {
          "production_line_id": "UUID",
          "line_name": "string",
          "active": true,
          "inspection_count": 0
        }
      ]
    }
  },
  "meta": {
    "request_id": "req-example"
  }
}
```
- Rates use `0.0–100.0` percentages. `average_quality_score` is `null` when no scored inspections exist; never fabricate `0` for missing scores.
- Empty-database behavior: numeric KPIs are `0`, rates are `0.0`, `average_quality_score` is `null`, and arrays are empty. No synthetic inspection or production-line records are returned.
- `recent_inspections` ordering is newest `created_at` first; the proposed default limit is the first page of recent records only.
- **Confirmed PDF Concepts vs Proposed Keys**: Confirmed PDF requirements cover KPI summaries (total, pass/fail rates, manual-review count, defect rate, avg score), recent inspections, defect distribution, batch trend, and active line/camera summaries. The exact JSON object/property names above—and convenience counts/fields (`pass_count`, `fail_count`, `product_id`, `product_name`, `batch_id`, `defect_count`, `percentage`, `average_quality_score` per batch, `inspection_count` per line, `active`)—are **proposed additions** not frozen by the original PDFs.

### 5.9 `GET /api/v1/analytics/defects` — Proposed Defect Analytics Contract

> **`PROPOSED — PENDING_APPROVAL`** — Approval owner: **Developer 1 (Shoaib) + Developer 2 (Frontend Developer)**.

- **Query Parameters**:
  - `date_from` (`string`, ISO 8601 UTC, optional)
  - `date_to` (`string`, ISO 8601 UTC, optional)
  - `product_id` (`UUID` string, optional)
  - `batch_id` (`UUID` string, optional)
  - `production_line_id` (`UUID` string, optional)
  - `granularity` (`string`, optional, default `day`; allowed `day` or `week`)
- **Response `data` Shape**:
```json
{
  "summary": {
    "total_inspections": 0,
    "total_defects": 0,
    "defect_rate": 0.0
  },
  "defect_trend": [
    { "period": "2026-12-18", "total_inspections": 0, "defect_count": 0, "defect_rate": 0.0 }
  ],
  "pass_fail_trend": [
    { "period": "2026-12-18", "pass_count": 0, "fail_count": 0, "manual_review_count": 0 }
  ],
  "common_categories": [
    { "defect_type": "scratch", "count": 0, "percentage": 0.0 }
  ],
  "severity_distribution": {
    "low": 0,
    "medium": 0,
    "high": 0,
    "critical": 0
  },
  "batch_comparisons": [
    {
      "batch_id": "UUID",
      "batch_code": "string",
      "total_inspections": 0,
      "defect_count": 0,
      "pass_rate": 0.0,
      "average_quality_score": null
    }
  ],
  "line_comparisons": [
    {
      "production_line_id": "UUID",
      "line_name": "string",
      "total_inspections": 0,
      "defect_count": 0,
      "pass_rate": 0.0
    }
  ]
}
```
- The five period/comparison sections are `defect_trend`, `pass_fail_trend`, `common_categories`, `severity_distribution`, and `batch_comparisons` / `line_comparisons`.
- Empty or insufficient data returns zeroed summary values and empty arrays. The backend must not synthesize analytics values or imply that records exist when they do not.

### 5.10 `GET` / `PATCH /api/v1/settings/quality-rules` — Proposed Rules Schema

> **`PROPOSED — PENDING_APPROVAL`** — Approval owner: **Developer 1 (Shoaib) + Developer 2 (Frontend Developer)**. *(Note: Dev 1 reviews and approves the proposed backend integration contract; actual AI/ML model implementation and threshold calibration require later technical verification and are not tested or validated yet.)*

- **`rules` JSONB Shape**:
```json
{
  "pass_min_score": 90.0,
  "manual_review_min_score": 70.0,
  "severity_penalties": {
    "low": 5.0,
    "medium": 15.0,
    "high": 30.0,
    "critical": 100.0
  },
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
- `GET` returns `{ id, version, active_from, created_by, rules }`.
- `PATCH` validates `0 <= manual_review_min_score < pass_min_score <= 100`, non-negative penalties and caps, and `0.0 <= deduplication_iou_threshold <= 1.0`. It creates a new `QualityRuleVersion` row (`v2`, `v3`, ...) and never mutates past inspections.
- The `90.0` / `70.0` thresholds are **documented demo defaults**, not universal manufacturing standards. The backend remains the sole owner of the final `quality_score` and `PASS` / `FAIL` / `MANUAL_REVIEW` decision.

### 5.11 `GET /api/v1/storage/{storage_key:path}` — Proposed Local Signed-Storage Route

> **`PROPOSED — PENDING_APPROVAL`** — Approval owner: **Developer 1 (Shoaib) + Developer 2 (Frontend Developer)** where frontend/API behavior requires agreement. This route is for the local storage adapter only.

- **Query Parameters**:
  - `expires` (`integer`, Unix timestamp, required)
  - `signature` (`string`, hex HMAC-SHA256, required)
- **Verification**:
  - Validate `storage_key` with the existing traversal-safe storage-key validator.
  - Verify the HMAC signature and expiration using `LocalStorageBackend.verify_signed_url_signature`.
  - Reject expired or invalid signatures with `403 FORBIDDEN`.
  - Reject invalid storage keys with `400 VALIDATION_ERROR`.
  - Return `404 RESOURCE_NOT_FOUND` when the signed key is valid but the object is absent.
- **Response**:
  - Stream the stored bytes with a safe `Content-Type` and `Cache-Control: private, max-age=<remaining-seconds>`.
  - Never expose the local filesystem path in headers, errors, or logs.
- **Backend Wiring Requirements**:
  - Expose `StorageDep = Annotated[StorageBackend, Depends(get_storage_backend)]` in `backend/app/api/deps.py`.
  - Register the local signed-storage handler in the API router.
  - Call `reset_storage_backend()` during application shutdown alongside `reset_engine()`.
  - Wrap blocking storage operations (`put_bytes`, `delete`, `get_signed_url`, `get_bytes`) in `starlette.concurrency.run_in_threadpool` when called from `async def` endpoints.
  - Clean up uploaded files if the associated database transaction fails.
- **Supabase Boundary**: `STORAGE_BACKEND=supabase` uses provider-issued signed URLs and a separate implementation. Live Supabase verification is **not claimed** here; it requires real credentials and successful integration testing.

### 5.12 `model_summary` — Proposed Dual-Model Summary

> **`PROPOSED — PENDING_APPROVAL`** — Approval owner: **Developer 1 (Shoaib) + Developer 2 (Frontend Developer)**. *(Note: Dev 1 reviews and approves the proposed backend integration contract; actual YOLO and PatchCore model implementation, outputs, and behavior require later technical verification and have not been tested.)*

- Preserve the top-level `model_summary` keys from Section 5.2: `model_name`, `model_version`, `inference_status`, `warnings`.
- Add a nested `models` object so known-defect and unknown-anomaly outputs remain separately traceable:
```json
"model_summary": {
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
- Top-level `inference_status` rules: `success` (both models ran cleanly), `partial` (one succeeded and one was `unavailable` or `failed`), `unavailable` (neither model ready), `failed` (execution errored).
- `confidence` (YOLO) and `anomaly_score` (PatchCore) remain distinct fields. Never combine them into one misleading confidence score. Missing outputs remain `null` or explicitly `unavailable`.

### 5.13 `CurrentContext` — Proposed Demo Authentication Context

> **`PROPOSED — PENDING_APPROVAL`** — Approval owner: **Developer 1 (Shoaib) + Developer 2 (Frontend Developer)**. This is development/demo behavior, not production security.

- Default `AUTH_MODE=demo`.
- Implement an injectable `CurrentContext` dependency exposing `factory_id`, `user_id`, and `role`.
- In demo mode, resolve the seeded `DEMO_FACTORY_ID`, `DEMO_ADMIN_ID`, and `role="admin"` from `backend/app/db/seed.py`.
- Keep the dependency extensible for future JWT/Supabase verification. Do **not** invent `/api/v1/auth/*` login, registration, or token routes.
- The frontend must show a visible `"Demo Mode"` indicator and must not call uncatalogued auth routes.
- Demo authentication must never be represented as production security.

### 5.14 Multi-Product Resolution & Feedback Dataset Curation *(Compatible Extensions)*

- Products declare optional `category` and `inspection_criteria` keys (`product_family`, `product_profile`, `camera_view`, `lighting_profile`, `camera_calibration`, `quality_rules` overrides) consumed by `ai-model/src/ai_model/product_profiles.py` and `registry.py`.
- Supported initial families: `metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging` (extensible). PatchCore memory banks enforce strict `product_profile` + `camera_view` matching without fallback across unrelated products.
- **`GET /api/v1/feedback-dataset`** *(Compatible Admin/Supervisor Extension)*: Paginated read-only listing of human-reviewed `FeedbackDatasetItem` entries (`included_in_training: false` until manually curated & exported offline; human reviews never trigger automatic retraining).

### 5.15 Public Dataset Coverage & Hackathon Demo Catalog (`PUBLIC_DATASETS_ONLY_DEMO`)

- **`GET /api/v1/product-families`** (`200 OK`): Returns all 6 configured product families (`metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging`), target YOLO architecture (`yolo26s`), verified public dataset license records (`ai-model/configs/public_datasets_registry.yaml`), live disk counts (`local_image_count`, `local_normal_image_count`, `local_defective_image_count`), `coverage_status` (`DATASET_PENDING_APPROVAL`, `PROXY_ONLY`, `REAL_DATASET_PRESENT_PENDING_TRAINING`, `REAL_DATASET_AND_MODELS_READY`, or `DATASET_BLOCKED`), and explicit limitations.
- **`GET /api/v1/demo/samples`** (`200 OK` / `422`): Lists selectable demonstration samples filtered optionally by `?product_family=...`, strictly distinguishing downloaded public dataset images (`sample_origin="public_dataset_sample"`, `is_real_dataset=true`) from programmatically generated synthetic demonstration fixtures (`sample_origin="synthetic_demo_fixture"`, `is_real_dataset=false`).
- **`GET /api/v1/demo/samples/{sample_id}/image`** (`200 OK` / `404`): Streams safe PNG/JPEG bytes for an allowlisted demo sample ID (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`).

---

## 6. Conflict Log vs. Legacy Repository Docs

The following legacy repository documents predate `Shared Contract v1.0` and conflict with this contract:
1. `docs/09_API_DOCUMENTATION.md` & `.env.example` used `/api` base path, synchronous `POST /api/inspect` (`200`/`201`), integer IDs, pixel `bbox: {x1,y1,x2,y2}`, `status: PASS/FAIL`, and no response envelope (`{data, meta}`). **Superseded by `docs/shared/API_CONTRACT.md`.**
2. `docs/08_DATABASE_DESIGN.md` & `docs/04_TECH_STACK.md` proposed SQLite MVP and 4 tables instead of PostgreSQL + Alembic + 16-table UUID schema. **Superseded by `docs/backend/BACKEND_ARCHITECTURE.md`.**
3. `docs/11_DEFECT_CLASSIFICATION.md` used pixel bounding boxes and 3-tier severity (`low|medium|high`) instead of normalized `0..1` `{x, y, width, height}`, 4-tier severity (`low|medium|high|critical`), and separate `Unknown anomaly` path.

---

## 7. OPEN QUESTIONS & Contract Resolution Status (`BE-02`)

Per the specification rule ("record ambiguity under OPEN QUESTIONS rather than guessing"), each item below records evidence from both PDFs, integration impact, and current approval status. Items marked `NEEDS_TEAM_APPROVAL` or `BLOCKED_ON_APPROVAL` must **not** be guessed or silently added as undocumented endpoints.

| ID | Topic | PDF Evidence & Integration Impact | Proposed Decision & Approval Status | Blocking Phase |
| :--- | :--- | :--- | :--- | :--- |
| `OQ-01` | **Authentication & Session Endpoints** | PDF 1 p8 allows `/login (only if auth configured)` or clearly documented demo mode; PDF 2 p3/p5 allows optional Supabase auth or controlled mock login for demo. Neither PDF defines `/api/v1/auth/*` routes in the Shared Endpoint Catalogue (p4). | `PROPOSED — PENDING_APPROVAL (Dev 1 + Dev 2)`: `AUTH_MODE=demo` default, injectable `CurrentContext`, no auth routes. See Section 5.13. | `BE-22` (soft dependency for `BE-08` factory scoping) |
| `OQ-02` | **Batch Detail / Update Routes** | Catalogue (p4) specifies `GET /api/v1/batches` and `POST /api/v1/batches` only. PDF 1 p7 mentions batch status/dates, but `GET/PATCH /api/v1/batches/{batch_id}` are omitted from the catalogue. | `PROPOSED — PENDING_APPROVAL (Dev 1 + Dev 2)`: keep `GET` & `POST` only for MVP; no `{batch_id}` detail/patch routes unless approved. | `BE-09` |
| `OQ-03` | **Production Line, Machine & Camera Lookups** | PDF 2 p4 & PDF 1 p4 state camera/machine/sensor endpoints are advanced and must be documented before implementation. `POST /api/v1/inspections` accepts optional `production_line_id` and `camera_id` UUIDs, and PDF 1 p8 lists `/settings/cameras`. | `PROPOSED — PENDING_APPROVAL (Dev 1 + Dev 2)`: keep optional nullable UUIDs; defer production-line/machine/camera CRUD and lookup routes post-MVP. | Advanced / Post-MVP |
| `OQ-04` | **`POST /api/v1/reports` Body, List & Download URL** | PDF 2 p8 defines `reports.filters` JSONB and ReportLab PDF; PDF 1 p7 specifies date/product/batch/line filters and `GET /api/v1/reports/{report_id}` returning download URL. Exact `POST` request keys (`inspection_id` vs `filters`), whether `GET /api/v1/reports` list is needed, and signed URL vs `/download` endpoint are unspecified. | `PROPOSED — PENDING_APPROVAL (Dev 1 + Dev 2)`: `report_type` + `inspection_id` / `filters`; signed `download_url`; no listing endpoint. See Section 5.7. | `BE-21` |
| `OQ-05` | **`GET /api/v1/dashboard/overview` Nested Keys** | PDF 1 p7 & PDF 2 p4 specify KPI summary (total, pass/fail rates, manual-review count, defect rate, avg score), recent inspections, defect distribution, batch trend, and active line/camera summaries, without an explicit JSON example. | `PROPOSED — PENDING_APPROVAL (Dev 1 + Dev 2)`: exact `kpis`, `recent_inspections`, `defect_distribution`, `batch_trend`, `line_camera_summary` keys in Section 5.8. | `BE-20` |
| `OQ-06` | **`GET /api/v1/analytics/defects` Nested Keys** | PDF 1 p7 specifies defect trend, common categories, pass/fail trend, severity distribution, and batch/line comparisons; `predictive-quality` fields are listed in PDF 2 p9 (`forecast_window`, `risk_level`, `predicted_defect_rate`, `uncertainty`, `training_data_range`, `sample_count`, `model_version`, `generated_at`, `warnings`). Exact nested JSON keys for `/analytics/defects` are unspecified. | `PROPOSED — PENDING_APPROVAL (Dev 1 + Dev 2)`: query parameters and five period/comparison sections in Section 5.9. | `BE-20` |
| `OQ-07` | **`/settings/quality-rules` JSON Schema** | PDF 2 p5/p7/p8 defines `quality_rule_versions.rules` JSONB and demo defaults (`PASS >= 90`, `MANUAL_REVIEW 70-89` or unresolved anomaly, `FAIL < 70` or critical defect). Exact `rules` JSONB property names need Dev 1 + Dev 2 alignment. | `PROPOSED — PENDING_APPROVAL (Dev 1 + Dev 2)`: configurable thresholds, penalties, caps, IoU deduplication, and explicit overrides in Section 5.10. Dev 1 approves backend integration contract; actual model behavior requires later technical verification. Demo thresholds are not universal standards. | `BE-16` |
| `OQ-08` | **Combined YOLO + PatchCore `model_summary`** | PDF 2 p5 shows `model_summary` as one object (`model_name`, `model_version`, `inference_status`, `warnings`), while p8 requires keeping known detections and unknown anomalies separately traceable and persisting `model_runs`. Exact dual-model summary shape needs Dev 1 + Dev 2 sign-off. | `PROPOSED — PENDING_APPROVAL (Dev 1 + Dev 2)`: preserve top-level keys and add nested `models.known_defect` / `models.unknown_anomaly`; keep `confidence` and `anomaly_score` distinct. Dev 1 approves backend integration contract; actual model implementation/outputs require later technical verification. See Section 5.12. | `BE-12`–`BE-14` |
| `OQ-09` | **Optional AI Copilot Scope** | PDF 2 p3/p9 and PDF 1 p9 mark AI Copilot as optional stretch scope with read-only allowlisted tools (`get_inspection`, `get_batch_summary`, `get_defect_trends`, `get_possible_root_causes`, `get_quality_rules`). No endpoint is in Shared Endpoint Catalogue. | `DEFERRED_STRETCH` *(Out of MVP; must be documented here before implementation)* | Post-MVP / Stretch |
| `OQ-10` | **Backend Test Directory Convention** | Root repo contains `tests/backend-tests/`, whereas PDF 2 p7 specifies `backend/tests/{unit,integration,ml}`. | `RESOLVED_FOR_BACKEND` *(Use `backend/tests/{unit,integration,ml}` per PDF 2 p7 and backend isolation rules; preserve `tests/backend-tests/` untouched)* | `BE-03`–`BE-25` |

> **Status discipline**: `OQ-01` through `OQ-08` remain `PENDING_APPROVAL`. No proposal in this document is a team-approved contract commitment. `OQ-09` remains deferred stretch scope and `OQ-10` remains resolved for the backend test layout only.

### Additional Proposed Contract Items Pending Sign-Off
- **Reference Images Multipart Field (`POST /api/v1/products/{product_id}/reference-images`)**: Proposed multipart field `images` and `201 Created` payload in Section 5.6 (`PENDING_APPROVAL — Dev 2 (Frontend Developer)`).
- **Local Signed Storage Route (`GET /api/v1/storage/{storage_key:path}`)**: Proposed signed local-file retrieval endpoint in Section 5.11 (`PENDING_APPROVAL — Dev 1 (Shoaib) + Dev 2 (Frontend Developer)`).

---

## 8. Deferred Scope & Decision History

### Deferred Scope Summary
- **Auth Routes (`OQ-01`)**: No `/api/v1/auth/*` endpoints in MVP (`AUTH_MODE=demo` default via `CurrentContext`).
- **Batch Detail / Patch (`OQ-02`)**: `GET/PATCH /api/v1/batches/{batch_id}` deferred unless Frontend confirms they are needed.
- **Production Line, Machine & Camera APIs (`OQ-03`)**: CRUD/lookup routes deferred post-MVP; optional `production_line_id` and `camera_id` UUIDs are validated when passed.
- **AI Copilot (`OQ-09`)**: Stretch scope only; omitted from MVP.

### Contract Revision History
| Revision | Date | Status | Summary |
| :--- | :--- | :--- | :--- |
| `v1.0` | 2026-12-18 | `CONFIRMED_BASELINE` *(with `OQ-01`–`OQ-09` open)* | Initial `/api/v1` contract reconciled strictly from `Updated_Backend_Developer_Specification.pdf` and `Updated_Frontend_Developer_Specification.pdf`. |
| `v1.1-PROPOSED` | 2026-12-18 | `PENDING_TEAM_APPROVAL` *(not yet approved)* | Added clearly marked `PROPOSED — PENDING_APPROVAL` sections (`5.6`–`5.13`) covering `OQ-01`–`OQ-08`, `/reference-images` multipart field `images`, local signed-storage endpoint `GET /api/v1/storage/{storage_key:path}`, and Section 8 deferred-scope & revision notes aligned with [OPEN_QUESTIONS_DECISIONS.md](OPEN_QUESTIONS_DECISIONS.md). |
| `v1.1-PROPOSED (Rev 2)` | 2026-12-18 | `PENDING_TEAM_APPROVAL` *(not yet approved)* | Corrected approval ownership from the legacy 3-developer naming to the actual 2-developer team (`Developer 1 — Shoaib Pathan` for Backend/DB/AI-ML integration coordination; `Developer 2 — Frontend Developer` for Frontend/API compatibility; no Developer 3). Linked [TEAM_APPROVAL_DEV1.md](TEAM_APPROVAL_DEV1.md), [TEAM_APPROVAL_DEV2.md](TEAM_APPROVAL_DEV2.md), and [TEAM_APPROVAL_TRACKER.md](TEAM_APPROVAL_TRACKER.md). Marked `OQ-07`/`OQ-08` actual model behavior as requiring later technical verification. |
| `v1.1-IMPL` | 2026-12-18 | `BACKEND_IMPLEMENTED` *(Dev 2 approval still `PENDING_APPROVAL`)* | Implemented complete backend baseline (`BE-08`–`BE-22`, OpenAPI exported in `backend/openapi.json`), including safe unused-only `DELETE /api/v1/products/{product_id}` and `GET /api/v1/inspections/{inspection_id}/reviews`. All proposed decisions keep `PENDING_APPROVAL` until Developer 2 (Frontend) confirms compatibility. |
| `v1.2-IMPL` | 2026-12-18 | `AI_STORAGE_INTEGRATED` *(Dev 2 approval still `PENDING_APPROVAL`)* | Added multi-product AI resolution (`ProductProfileContext`, `MultiProductModelRegistry`, 6 families), multi-bucket storage routing (`inspection-images`, `reference-images`, `inspection-evidence`, `inspection-reports`) + PostgreSQL metadata migration `0003`, product-level `quality_rules` override support, and `GET /api/v1/feedback-dataset`. |
| `v1.3-IMPL` | 2026-12-18 | `PUBLIC_DEMO_CATALOG_ADDED` *(Dev 2 approval still `PENDING_APPROVAL`)* | Added `GET /api/v1/product-families`, `GET /api/v1/demo/samples`, and `GET /api/v1/demo/samples/{sample_id}/image` (`PUBLIC_DATASETS_ONLY_DEMO` + `YOLO26s` target + explicit synthetic vs public dataset separation). Exported `backend/openapi.json` (`21` paths, `91` schemas). |
