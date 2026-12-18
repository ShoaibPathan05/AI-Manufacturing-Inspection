# API_DOCUMENTATION.md — Local REST API Reference (FastAPI `/api/v1`)

> **Owner**: Developer 1 — Shoaib Pathan (Backend & AI/ML Integration Lead)  
> **Status**: Implemented and locally verified against PostgreSQL `16.16`.  
> **Base URL**: `http://127.0.0.1:8000`  
> **API Prefix**: `/api/v1`  
> **Interactive Docs**: `/docs` (Swagger UI), `/redoc`, machine-readable `/openapi.json` and snapshot [`backend/openapi.json`](../backend/openapi.json).  
> **Contract Source of Truth**: [`docs/shared/API_CONTRACT.md`](shared/API_CONTRACT.md) (where legacy `09_API_DOCUMENTATION.md` conflicts, the shared contract and generated OpenAPI schema win).  
> **No Supabase Required**: All endpoints work locally with `STORAGE_BACKEND=local`.

---

## 1. Conventions

### Response Envelopes
Success:
```json
{ "data": { }, "meta": { "request_id": "..." } }
```
Paginated list adds:
```json
"meta": { "request_id": "...", "pagination": { "page": 1, "page_size": 50, "total": 0, "total_pages": 0 } }
```
Error:
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": null }, "request_id": "..." }
```

### Common Status Codes
| Code | Meaning |
| :--- | :--- |
| `200` | Success (GET/PATCH/POST non-created) |
| `201` | Created (register) |
| `202` | Accepted async job (inspection upload, report generation) |
| `400` | Invalid upload/request semantics (e.g., unsupported `ip_camera`) |
| `401` | Missing/invalid JWT credentials |
| `403` | Role/permission denied |
| `404` | Unknown ID or JWT-only auth endpoint in `AUTH_MODE=demo` |
| `409` | Conflict / duplicate resource |
| `413` | Upload exceeds `MAX_UPLOAD_SIZE_MB` |
| `422` | Pydantic validation error |
| `429` | Rate limit exceeded |

### Enums
- `Decision`: `PASS`, `FAIL`, `MANUAL_REVIEW`
- `InspectionStatus`: `queued`, `processing`, `completed`, `failed`
- `Severity`: `low`, `medium`, `high`, `critical`
- `DefectSource`: `known_model`, `anomaly_model`, `human_review`
- `ReviewAction`: `confirm_defect`, `false_positive`, `correct_defect_type`, `change_severity`, `accept_with_reason`
- `ReferenceProfileStatus`: `not_ready`, `building`, `ready`, `failed`
- `Roles`: `admin`, `supervisor`, `operator`, `inspector`
- `bbox`: `{ "x", "y", "width", "height" }` normalized `[0, 1]` or `null`

---

## 2. Authentication & RBAC

- **`AUTH_MODE=demo` (default)**: Seeded factory/user context; no login required. JWT-only endpoints `POST /auth/register`, `POST /auth/login`, `POST /auth/logout` return `404` by design. `/auth/me`, `/auth/roles`, `/auth/token` remain available for local development.
- **`AUTH_MODE=jwt`**: Send `Authorization: Bearer <JWT>` with `sub`, `factory_id`, `role`, `exp` claims. Invalid/expired/revoked tokens return `401`. Role checks return `403`. Multi-factory isolation returns `404` for cross-factory IDs.
- Passwords use PBKDF2-HMAC-SHA256 (260,000 iterations). JWT HS256 signing secret comes only from `SECRET_KEY` in `.env`.
- Admin endpoints require `admin` role; quality-rule updates require `admin`/`supervisor`; regular inspection/product/batch/report endpoints are available to authenticated factory users.

| Method | Path | Summary |
| :--- | :--- | :--- |
| GET | `/api/v1/auth/me` | Current user identity, factory scope, role, permissions |
| GET | `/api/v1/auth/roles` | RBAC roles, permission matrix, current caller permissions |
| POST | `/api/v1/auth/register` | JWT mode only: register factory admin account (201) |
| POST | `/api/v1/auth/login` | JWT mode only: email/password login -> JWT |
| POST | `/api/v1/auth/logout` | JWT mode only: revoke token `jti` |
| POST | `/api/v1/auth/token` | Dev/test token issuance for active user in current factory |

---

## 3. Models & Readiness

| Method | Path | Summary |
| :--- | :--- | :--- |
| GET | `/api/v1/models` | Pretrained artifacts (`YOLO26s`, `PatchCore (WideResNet50-2)`) + registered manifests + ONNX availability |
| GET | `/api/v1/models/health` | Live artifact checksum/health and verified runtime status (`partial` when only PatchCore approved manifests exist) |
| GET | `/api/v1/models/readiness` | Honest readiness for all 6 product families |
| GET | `/api/v1/models/versions` | Registered manifest versions with live checksum verification |
| GET | `/api/v1/models/profiles/status` | Per-family profile/model readiness status |

Readiness labels include `READY`, `LIMITED`, `PROXY_ONLY`, `MODEL_UNAVAILABLE`, `INSUFFICIENT_REFERENCE_DATA`, `MANUAL_REVIEW_REQUIRED`. Readiness is computed from verified artifacts/profiles; unavailable models are never marked READY.

---

## 4. Datasets & License Provenance

| Method | Path | Summary |
| :--- | :--- | :--- |
| GET | `/api/v1/datasets` | Approved datasets list with license, attribution, availability flags |
| GET | `/api/v1/datasets/category-coverage` | Approved dataset coverage & annotation readiness per category |
| GET | `/api/v1/datasets/provenance` | License provenance and local archive verification evidence |
| GET | `/api/v1/datasets/{dataset_key}` | Detail for one approved dataset (`visa`, `btad`, `plastic_shampoo_bottle`) |

Approved datasets only: VisA (CC BY 4.0), BTAD (CC BY-SA 4.0), Plastic Shampoo Bottle (CC BY 4.0; Cloudflare-gated download documented blocked). Unapproved datasets in the YAML catalog remain `download_approved_by_user: false` and are not downloadable.

---

## 5. Product Families & Demo Fixtures

| Method | Path | Summary |
| :--- | :--- | :--- |
| GET | `/api/v1/product-families` | All 6 supported families with honest coverage/readiness and real local counts |
| GET | `/api/v1/product-families/{family_id}` | Detail for one family (404 unknown) |
| GET | `/api/v1/product-families/{family_id}/readiness` | Readiness/status for one family |
| GET | `/api/v1/demo/samples` | Public dataset samples if present, plus clearly labeled synthetic fixtures |
| GET | `/api/v1/demo/samples/{sample_id}/image` | Safe image bytes for a sample |

Six families: `metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging`.

---

## 6. Core Inspection Workflow

| Method | Path | Summary |
| :--- | :--- | :--- |
| GET/POST | `/api/v1/products` | List paginated products / create profile |
| GET/PATCH/DELETE | `/api/v1/products/{product_id}` | Product detail / update / delete unused product |
| POST | `/api/v1/products/{product_id}/reference-images` | Upload normal/reference images (`REF-01`; does not auto-mark READY) |
| GET/POST | `/api/v1/batches` | List paginated batches / create batch |
| POST | `/api/v1/inspections` | Upload image (multipart), validate, persist, return `202 Accepted` with queued inspection |
| GET | `/api/v1/inspections` | List inspection history with filters/pagination |
| GET | `/api/v1/inspections/{inspection_id}` | Full inspection detail, defects, score breakdown, model summary, signed media URLs |
| POST | `/api/v1/inspections/{inspection_id}/review` | Append human-in-the-loop review (immutable raw AI predictions) |
| GET | `/api/v1/inspections/{inspection_id}/reviews` | Chronological review audit |
| GET | `/api/v1/feedback-dataset` | Reviewed items queued for offline training |
| GET | `/api/v1/inspections/{inspection_id}/root-cause` | Hypotheses or honest `insufficient_data` |
| GET | `/api/v1/storage/{storage_key:path}` | Signed local object retrieval |

### Decision Rules
- Deterministic quality score `0-100` and `PASS`/`FAIL`/`MANUAL_REVIEW` computed by backend rules (`DEFAULT_PASS_SCORE_MIN=90`, `DEFAULT_MANUAL_REVIEW_SCORE_MIN=70`, versioned in `quality_rule_versions`).
- Unknown anomaly, model unavailable, or model disagreement => `MANUAL_REVIEW` (never silently PASS/FAIL).
- YOLO `confidence` and PatchCore `anomaly_score` remain separate fields; they are never mixed.
- `affected_area_mm2` stays `null` unless product camera calibration is configured.

---

## 7. Reports, Dashboard & Analytics

| Method | Path | Summary |
| :--- | :--- | :--- |
| POST | `/api/v1/reports` | Queue ReportLab PDF (`inspection` or `summary`) -> `202` |
| GET | `/api/v1/reports` | Paginated factory report list |
| GET | `/api/v1/reports/{report_id}` | Report status and signed download URL when ready |
| GET | `/api/v1/reports/{report_id}/metadata` | Report metadata without bytes download |
| GET | `/api/v1/dashboard/overview` | Factory KPIs, recent inspections, trends |
| GET | `/api/v1/analytics/defects` | Defect trends, severity breakdown, batch/line comparisons |
| GET | `/api/v1/analytics/predictive-quality` | Statistical risk trend or honest `insufficient_data` |
| GET/PATCH | `/api/v1/settings/quality-rules` | Read active rules / create new rule version (admin/supervisor) |

---

## 8. Administration (Admin Role)

| Method | Path | Summary |
| :--- | :--- | :--- |
| GET | `/api/v1/admin/system-health` | System health + active non-secret config |
| GET/POST | `/api/v1/admin/users` | List / create factory users |
| PATCH | `/api/v1/admin/users/{user_id}` | Update name, role, active flag, password |
| PATCH | `/api/v1/admin/users/{user_id}/role` | Assign validated role |
| GET | `/api/v1/admin/audit-logs` | Factory audit trail newest-first |
| GET | `/api/v1/admin/config` | Non-secret effective config + stored overrides |
| GET | `/api/v1/admin/models/availability` | Verified artifact availability + per-family readiness |
| POST | `/api/v1/admin/registries/sync` | Mirror approved manifests + dataset registry YAML into DB tables |

---

## 9. Conveyor-Belt Video Inspection (Preserved Concurrent Module)

| Method | Path | Summary |
| :--- | :--- | :--- |
| POST | `/api/v1/videos` | Upload conveyor-belt video (`MP4`, `AVI`, `MOV`) |
| POST | `/api/v1/videos/{video_id}/start` | Queue background processing |
| GET | `/api/v1/videos` | List video inspection jobs |
| GET | `/api/v1/videos/{video_id}` | Status, progress, summary statistics |
| GET | `/api/v1/videos/{video_id}/products` | Tracked products detected in video |
| GET | `/api/v1/videos/{video_id}/products/{tracking_label}` | Single tracked product result + evidence URLs |
| GET | `/api/v1/videos/{video_id}/report` | Video-level summary + signed PDF download URL |

Additional video-inspection notes live in [`VIDEO_INSPECTION_FRONTEND_INTEGRATION.md`](../VIDEO_INSPECTION_FRONTEND_INTEGRATION.md) and [`VIDEO_INSPECTION_IMPLEMENTATION_REPORT.md`](../VIDEO_INSPECTION_IMPLEMENTATION_REPORT.md).

---

## 10. Health Probe

| Method | Path | Summary |
| :--- | :--- | :--- |
| GET | `/health` | Service and PostgreSQL connectivity probe (no auth, no secrets/paths) |

---

## 11. OpenAPI & Testing Artifacts

- Static OpenAPI snapshot: [`backend/openapi.json`](../backend/openapi.json) (regenerated from `create_app().openapi()`; counts recorded in [TEST_REPORT.md](TEST_REPORT.md)).
- Automated tests exercise auth modes, RBAC, validation errors, pagination, upload security, workflow, reports, registry, and real ONNX/PatchCore inference. See [TEST_REPORT.md](TEST_REPORT.md).
- Frontend integration instructions: [FRONTEND_INTEGRATION_GUIDE.md](FRONTEND_INTEGRATION_GUIDE.md).
