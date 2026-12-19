# FRONTEND_INTEGRATION_GUIDE.md — Frontend ↔ Backend Integration Contract

> **Owner of backend contract**: Developer 1 — Shoaib Pathan  
> **Owner of `frontend/`**: Developer 2 — Frontend Developer  
> **Backend status**: `IMPLEMENTED_AND_TESTED_LOCALLY` (FastAPI + PostgreSQL 16.16, `AUTH_MODE=demo` default, JWT mode available; backend `76 passed, 1 warning in 123.56s`).  
> **Frontend status**: Source is present under `frontend/` (React/Vite/TypeScript app, API integration code, Vitest test files). Live browser/frontend E2E, frontend build, and frontend test execution were **not** run in this verification. `frontend/README.md` still has a stale `NOT INITIALIZED` line. No `frontend/` source was changed by this verification. Developer 2 formal sign-off remains `PENDING_APPROVAL`.

---

## 1. Connection & Configuration

| Item | Value |
| :--- | :--- |
| Backend base URL (local) | `http://127.0.0.1:8000` (or `http://localhost:8000`) |
| API v1 prefix | `/api/v1` |
| Interactive API docs | `http://127.0.0.1:8000/docs` (Swagger UI), `/redoc` |
| Machine-readable schema | `http://127.0.0.1:8000/openapi.json` and repo file [`backend/openapi.json`](../backend/openapi.json) |
| Health probe | `GET /health` (no auth; returns service, DB connectivity, model readiness) |
| CORS allowed origins (default) | `http://localhost:5173,http://127.0.0.1:5173` — set `CORS_ORIGINS` in `backend/.env` to add the frontend dev origin |
| Storage mode | `STORAGE_BACKEND=local`; all returned media URLs are local signed API URLs |
| Required env in frontend | Env keys observed in frontend source include `VITE_API_BASE_URL` and `VITE_DEMO_AUTH` (see `frontend/src/vite-env.d.ts` and `frontend/src/app/AuthProvider.tsx`) |

Start backend locally (PostgreSQL must be running):

```powershell
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

---

## 2. Authentication Modes

### `AUTH_MODE=demo` (default for local hackathon demo)
- Requests are scoped to the seeded default factory/context; no token needed for normal endpoints.
- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, and `POST /api/v1/auth/logout` intentionally return **`404`** in demo mode. Do **not** hardcode login calls when demo mode is active.
- `GET /api/v1/auth/me`, `GET /api/v1/auth/roles`, and `POST /api/v1/auth/token` remain available for local identity/RBAC inspection.

### `AUTH_MODE=jwt` (full auth)
1. `POST /api/v1/auth/register` creates a factory admin account (`201`).
2. `POST /api/v1/auth/login` with `{email, password}` returns `access_token` (Bearer HS256 JWT), `token_type`, `expires_in_seconds`, `user_id`, `factory_id`, `role`, `name`, `email`.
3. Send `Authorization: Bearer <access_token>` on every request.
4. `POST /api/v1/auth/logout` revokes the presented token `jti`; further use returns `401`.
5. `GET /api/v1/auth/me` returns identity, factory scope, role, and permissions; `GET /api/v1/auth/roles` lists roles/permission matrix.

Status codes to handle: `401` invalid/expired/revoked token, `403` role/permission denied, `404` unknown ID or cross-factory resource (factory isolation uses `404`), `429` rate limit exceeded.

---

## 3. Response Envelopes & Errors

Success:
```json
{ "data": { "...": "..." }, "meta": { "request_id": "req-..." } }
```
Paginated lists add `meta.pagination = { page, page_size, total, total_pages }`.

Error:
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": null }, "request_id": "req-..." }
```

- Every response carries `X-Request-ID`; clients may send their own safe `X-Request-ID` (max 64 chars `[A-Za-z0-9._:-]`).
- Upload limits: `MAX_UPLOAD_SIZE_MB` default 10; allowed image MIME types `image/jpeg,image/png,image/webp`; oversized uploads return `413`, unsupported/malformed uploads `400`/`422`.
- FastAPI/Pydantic returns `422` for validation errors in the standard error envelope (check `/docs` for exact schemas).
- The frontend must render `decision` and `quality_score` exactly as returned; it must never compute or override final decisions.

---

## 4. Recommended Screen → Endpoint Map

| Screen / Flow | Endpoints | Notes |
| :--- | :--- | :--- |
| App boot / health badge | `GET /health` | Shows DB connectivity and model readiness summary |
| Product family picker | `GET /api/v1/product-families`, `GET /api/v1/product-families/{family_id}`, `GET /api/v1/product-families/{family_id}/readiness` | Lists 6 families with real local counts, coverage status, readiness, limitations |
| Model health panel | `GET /api/v1/models`, `GET /api/v1/models/health`, `GET /api/v1/models/readiness`, `GET /api/v1/models/versions`, `GET /api/v1/models/profiles/status` | Readiness reflects verified on-disk artifacts only. `YOLO` defect model is absent; PatchCore per-profile approved state is shown |
| Datasets & licenses page | `GET /api/v1/datasets`, `GET /api/v1/datasets/category-coverage`, `GET /api/v1/datasets/provenance`, `GET /api/v1/datasets/{dataset_key}` | Shows CC licenses, attribution, verified archives; `plastic_shampoo_bottle` is blocked/not downloaded |
| Demo sample picker | `GET /api/v1/demo/samples?product_family=...`, `GET /api/v1/demo/samples/{sample_id}/image` | Synthetic fixtures carry `sample_origin="synthetic_demo_fixture"`, `is_real_dataset=false`. Real samples (if added later) carry `sample_origin="public_dataset_sample"`, `is_real_dataset=true` |
| Products & reference setup | `GET/POST /api/v1/products`, `GET/PATCH/DELETE /api/v1/products/{product_id}`, `POST /api/v1/products/{product_id}/reference-images` | Reference image upload is multipart (`images`) and does not automatically make a product model-ready unless backend policy marks it; real readiness is returned by family/model endpoints |
| Batch selection/create | `GET/POST /api/v1/batches` | Paginated list |
| Upload & inspect | `POST /api/v1/inspections` (multipart: product image + identifiers such as product/batch/line; check `/docs` for current fields) → `202 Accepted`; poll `GET /api/v1/inspections/{inspection_id}` | Queued async inspection returns `status` (`queued` → `processing` → `completed` or `failed`); final payload includes `quality_score`, `decision` (`PASS` / `FAIL` / `MANUAL_REVIEW`), `defects`, and signed media URLs |
| Camera capture | Browser `getUserMedia()` → capture JPEG/PNG blob → same `POST /api/v1/inspections` multipart upload | Backend expects uploaded image bytes; do not send `ip_camera` source (returns `400`) |
| Results viewer | `GET /api/v1/inspections/{inspection_id}` | Overlay `bbox` values (`{x, y, width, height}` normalized `0..1`) on the original image; show YOLO `confidence` and PatchCore `anomaly_score` as separate fields; show `affected_area_mm2` only when non-null (null without camera calibration) |
| Human review | `POST /api/v1/inspections/{inspection_id}/review`, `GET /api/v1/inspections/{inspection_id}/reviews` | Appends immutable review; raw model defects are never overwritten; queued feedback items are never auto-trained |
| Root cause / analytics | `GET /api/v1/inspections/{inspection_id}/root-cause`, `GET /api/v1/analytics/defects`, `GET /api/v1/analytics/predictive-quality` | May honestly return `status="insufficient_data"` when sensor/history data is missing |
| Reports | `POST /api/v1/reports` → `202`; `GET /api/v1/reports`, `GET /api/v1/reports/{report_id}`, `GET /api/v1/reports/{report_id}/metadata` | Poll report status, then open the returned PDF URL; `metadata` endpoint avoids downloading bytes |
| Dashboard & history | `GET /api/v1/dashboard/overview`, `GET /api/v1/inspections` | Inspection list supports pagination/filters |
| Quality rules | `GET/PATCH /api/v1/settings/quality-rules` | Writes require admin/supervisor |
| Admin console | `/api/v1/admin/system-health`, `/api/v1/admin/users`, `/api/v1/admin/users/{user_id}`, `/api/v1/admin/users/{user_id}/role`, `/api/v1/admin/audit-logs`, `/api/v1/admin/config`, `/api/v1/admin/models/availability`, `POST /api/v1/admin/registries/sync` | Admin role required |
| Conveyor-belt video inspection | `POST /api/v1/videos`, `POST /api/v1/videos/{video_id}/start`, `GET /api/v1/videos`, `GET /api/v1/videos/{video_id}`, `GET /api/v1/videos/{video_id}/products`, `GET /api/v1/videos/{video_id}/products/{tracking_label}`, `GET /api/v1/videos/{video_id}/report` | Multipart video upload (`MP4`, `AVI`, `MOV`), then start; poll progress/status. See `docs/VIDEO_INSPECTION_FRONTEND_INTEGRATION.md` |

Authoritative field-by-field schemas: `/docs` or `backend/openapi.json`. Endpoint documentation: [`docs/API_DOCUMENTATION.md`](API_DOCUMENTATION.md).

---

## 5. Domain Rules the UI Must Respect

1. **Never merge metrics**: `confidence` (YOLO known-defect detection), `anomaly_score` (PatchCore unknown anomaly), and `quality_score` (backend deterministic 0–100 rule score) are distinct fields. Unknown anomalies are returned as `defect_type = "Unknown anomaly"` until human classification.
2. **Decisions are backend-owned**: `PASS`, `FAIL`, `MANUAL_REVIEW` come from backend quality rules. Missing/unavailable model output or model disagreement must surface as `MANUAL_REVIEW`, not silently PASS/FAIL.
3. **Normalized boxes**: `bbox` is `{x, y, width, height}` in `[0, 1]` or `null`. Multiply by rendered image dimensions to draw overlays. Never assume pixel coordinates.
4. **Physical area**: `affected_area_mm2` is `null` unless camera calibration exists. Display `affected_area_px` / `affected_area_ratio` or omit physical units.
5. **Honest readiness labels**: Show readiness values verbatim: `READY`, `LIMITED`, `PROXY_ONLY`, `MODEL_UNAVAILABLE`, `INSUFFICIENT_REFERENCE_DATA`, `MANUAL_REVIEW_REQUIRED`. Do not relabel `PROXY_ONLY` as production-ready.
6. **Synthetic demo fixtures**: UI should visibly badge `sample_origin="synthetic_demo_fixture"` / `is_real_dataset=false` so demo fixtures are not mistaken for real factory or public-dataset images.
7. **YOLO26s COCO vs defect model**: The shipped `yolo26s.pt`/`yolo26s.onnx` checkpoint is ImageNet/COCO-pretrained and is **not** a trained manufacturing defect detector. Never map COCO class names to defect labels in the UI.
8. **Seed/availability**: `plastic_shampoo_bottle` is approval-recorded but download-blocked; its availability is `false` and no samples exist. `electronic_pcbs` has approved PatchCore per-PCB profiles; `plastic_products` has proxy-only PatchCore profiles; other families return no approved models until data/weights exist.
9. **Media URLs**: Use URLs returned by the API (signed, expiring). Do not construct storage paths or access local filesystem paths.
10. **Immutable reviews**: After submitting a review, refetch inspection detail and review list rather than mutating cached raw defects.

---

## 6. Minimal Client Examples

```ts
const API = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

async function apiGet<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
  return body.data as T;
}

// Demo mode: no login required.
const families = await apiGet("/api/v1/product-families");
const samples = await apiGet("/api/v1/demo/samples?product_family=electronic_pcbs");

// Upload an image for inspection (multipart; include fields required by /docs schema).
const form = new FormData();
form.append("product_id", productId); // required; optional: batch_id, source, etc. (see /docs)
form.append("image", file, file.name);
const created = await fetch(`${API}/api/v1/inspections`, {
  method: "POST",
  headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  body: form,
});
```

Poll `GET /api/v1/inspections/{inspection_id}` until `status` is `completed` or `failed`, then render `quality_score`, `decision`, defects (`bbox`, `defect_type`, `severity`, `confidence`, `anomaly_score`), and signed media URLs.

---

## 7. Integration Status & Open Items (Dev 2)

- [x] Frontend source exists under `frontend/` (`package.json`, `frontend/src/`, React/Vite/TS routes/features, API request helper, Vitest test files, existing `dist/`). Observed by inspection; not created or modified in this verification.
- [ ] Run frontend test files, TypeScript/Vite build, and live browser E2E against the local backend; record only observed results in `docs/TEST_REPORT.md` / `docs/13_TESTING.md` / `docs/frontend/FRONTEND_PROGRESS.md`.
- [ ] Verify CORS matches the actual dev server origin at runtime.
- [ ] Verify signed media/report URLs load in the browser and overlay alignment on real rendered viewport.
- [ ] Review and sign `docs/shared/TEAM_APPROVAL_DEV2.md` after actual verification (currently `PENDING_APPROVAL`).
- [ ] Correct stale `frontend/README.md` initialization status (frontend owner).

**Real vs mock disclosure**: Backend unit/integration/API tests were executed with FastAPI `TestClient` and local PostgreSQL `16.16`. No browser-driven frontend test, frontend build, or Vitest run was executed in this verification; no claim is made that frontend tests pass.
