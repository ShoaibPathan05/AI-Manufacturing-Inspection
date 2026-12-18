# Team Approval Sheet — Developer 2 (Frontend Developer)

> **Status**: `PENDING_APPROVAL` (Waiting for actual sign-off from Developer 2 — Frontend Developer)  
> **Team Role**: **Developer 2 — Frontend Developer** (Frontend Development, Frontend Architecture & UI, API Integration, Dashboard & Workflows, Frontend Compatibility Approval for API Contracts)  
> **Team Model**: **Two-Developer Team** (`Developer 1 — Shoaib Pathan` + `Developer 2 — Frontend Developer`). There is **no Developer 3**.  
> **Authoritative Sources**: [API_CONTRACT.md](API_CONTRACT.md) (`v1.1-PROPOSED (Rev 2)`) · [OPEN_QUESTIONS_DECISIONS.md](OPEN_QUESTIONS_DECISIONS.md) · [TEAM_APPROVAL_TRACKER.md](TEAM_APPROVAL_TRACKER.md)

---

## 1. Developer 2 Approval Scope & Purpose

This checklist collects **Developer 2 (Frontend Developer)** compatibility approval for all proposed API contracts affecting the web UI, API client types, uploads, media playback/download, dashboard charts, and inspection results rendering.

- **`REF-01` (Sole Dev 2 Approval)**: Reference-image multipart field `images` and `201 Created` payload (`POST /api/v1/products/{product_id}/reference-images`).
- **`OQ-01`–`OQ-08` & `STG-01` (Joint Dev 1 + Dev 2 Approval)**: Frontend compatibility approval required alongside Developer 1 (Shoaib Pathan) before backend sub-schemas are frozen and implemented.
- **Technical Verification Note (`OQ-07` & `OQ-08`)**: Frontend approval covers **JSON schema & UI rendering compatibility** only. Actual AI/ML model implementation, weights, and real detection/anomaly behavior require **later technical verification** and are **not tested or validated yet**.

---

## 2. Decisions Requiring Developer 2 Approval (`PENDING_APPROVAL`)

### A. Sole Frontend Compatibility Ownership

| ID | Endpoint & Topic | Proposed Contract for Frontend Integration | Dev 2 Decision (`[ ]` Select) | Status |
| :--- | :--- | :--- | :--- | :--- |
| `REF-01` | `POST /api/v1/products/{product_id}/reference-images` — **Multipart Field `images` & Response** | Repeatable `multipart/form-data` file field **`images`** (1+ files) + optional `image_type` (`normal` default \| `reference`); accepts JPEG/PNG/WebP up to `MAX_UPLOAD_SIZE_MB` (default `10` MB/file); atomic all-or-nothing validation (`400`, `404`, `413`, `422`); returns `201 Created` `{ data: { product_id, uploaded_count, images: [{ reference_image_id, storage_key, image_type, content_type, size_bytes, width, height, sha256, image_url, created_at }] }, meta: { request_id } }` | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |

### B. Joint Frontend Compatibility + Backend Decisions (`Dev 1 + Dev 2`)

| ID | Topic | Frontend Integration Impact & Exact Proposed Behavior | Dev 2 Decision (`[ ]` Select) | Status |
| :--- | :--- | :--- | :--- | :--- |
| `OQ-01` | **Authentication & Demo Context** | MVP defaults to `AUTH_MODE=demo` (`AUTH_MODE=demo` seeded factory/admin context). Frontend displays a visible `"Demo Mode"` banner and does **not** require `/login` or call `/api/v1/auth/*` endpoints. | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-02` | **Batches Scope (`GET/POST` only)** | MVP provides `GET /api/v1/batches` and `POST /api/v1/batches` only (no `GET/PATCH /api/v1/batches/{batch_id}`). Confirm batch creation/list/upload selector flows do not require a batch detail/update page in MVP. | `[ ]` Approve / `[ ]` Confirm No Detail/Patch Route Needed / `[ ]` Request `{batch_id}` Routes | `PENDING_APPROVAL` |
| `OQ-03` | **Lines, Machines & Cameras Deferral** | No `GET /api/v1/production-lines`, `/machines`, or `/cameras` endpoints in MVP (`production_line_id` and `camera_id` are optional nullable UUIDs). Browser webcam capture uses `navigator.mediaDevices.enumerateDevices()` with `source="webcam"`. | `[ ]` Approve / `[ ]` Request Read-Only Lookup Routes | `PENDING_APPROVAL` |
| `OQ-04` | **Reports Request & Signed Download** | `POST /api/v1/reports` sends `{ report_type: "inspection" \| "summary", inspection_id, filters }`; polls `GET /api/v1/reports/{report_id}` and opens `download_url` (`null` until `status="completed"`). No report list endpoint in MVP. | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-05` | **Dashboard Overview JSON Schema** | `GET /api/v1/dashboard/overview` returns `data.{ kpis, recent_inspections, defect_distribution, batch_trend, line_camera_summary }`. `average_quality_score` is `null` when unscored; arrays are empty when DB has no inspections. | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-06` | **Defect Analytics Query & JSON Schema** | `GET /api/v1/analytics/defects` accepts `date_from`, `date_to`, `product_id`, `batch_id`, `production_line_id`, `granularity=day\|week`; returns `summary` plus `defect_trend`, `pass_fail_trend`, `common_categories`, `severity_distribution`, `batch_comparisons`, `line_comparisons` (zeroed/empty when no data). | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-07` | **Quality Rules UI Schema** | `GET/PATCH /api/v1/settings/quality-rules` uses `rules` keys (`pass_min_score`, `manual_review_min_score`, `severity_penalties`, `per_defect_max_penalty`, `max_total_penalty_per_type`, `deduplication_iou_threshold`, `critical_defect_types`, `fail_on_critical_defect`, `manual_review_on_unknown_anomaly`, `manual_review_min_confidence`, `is_demo_default`). UI displays backend-owned `decision` & `quality_rule_version`. *(Actual model classes/thresholds require later technical verification.)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-08` | **Dual-Model `model_summary` Rendering** | Inspection detail keeps top-level `model_summary` keys plus nested `models.known_defect` and `models.unknown_anomaly`; UI renders YOLO `confidence` and PatchCore `anomaly_score` strictly separately and handles `null` / `unavailable` states without displaying fake zeros. *(Actual model outputs require later technical verification.)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `STG-01` | **Signed Local Media Retrieval URLs** | When `STORAGE_BACKEND=local`, image/report signed URLs resolve via `GET /api/v1/storage/{storage_key:path}?expires=...&signature=...` (read-only signed media URL fetched by `<img src>` / PDF link before expiry; no raw file paths exposed). | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |

---

## 3. Priority Items Needed to Unblock `BE-08` (Products & Reference Images)

Confirming these three items unblocks backend Phase `BE-08` (once Developer 1 also confirms `OQ-01` & `STG-01`):
1. `REF-01` (`images` multipart field & `201 Created` reference-image response)
2. `OQ-01` (`AUTH_MODE=demo` & Demo Mode UI expectation)
3. `STG-01` (`GET /api/v1/storage/{storage_key:path}` signed URL consumption in local dev)

---

## 4. Sign-Off Record (Developer 2)

- **Reviewer**: Developer 2 (Frontend Developer)
- **Decision Status**: `PENDING_APPROVAL` *(Not yet signed off)*
- **Signed By & Date**: *Pending*
- **Comments / Frontend Adjustments Requested**: *None recorded yet*
