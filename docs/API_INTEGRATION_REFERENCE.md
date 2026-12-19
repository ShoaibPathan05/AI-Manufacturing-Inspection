# Frontend–Backend API Integration Reference (Inspectra)

> **Stack**: React 18 + Vite (`frontend/`) ↔ FastAPI + SQLAlchemy + Alembic (`backend/`) ↔ PostgreSQL 16 ↔ Local Filesystem Storage (`./storage`) ↔ CPU ONNX ML (`YOLO26s` + `PatchCore WideResNet50-2`)

---

## 1. Environment & Base Configuration

- **Backend origin**: `http://127.0.0.1:8000` (API prefix `/api/v1`)
- **Frontend origin**: `http://localhost:5173`
- **Frontend env**: `VITE_API_BASE_URL=http://127.0.0.1:8000` (default fallback `http://localhost:8000` in `frontend/src/lib/api/client.ts`)
- **Backend storage mode**: `STORAGE_BACKEND=local`, `LOCAL_STORAGE_DIR=./storage` (Supabase variables remain blank/inactive)
- **Media & PDF URL resolution**: Backend signed routes return relative paths (`/api/v1/storage/...`). `resolveMediaUrl()` in `frontend/src/lib/api/client.ts` prepends `API_ORIGIN` automatically.

---

## 2. Authentication Flow

- **Endpoints**:
  - `GET /api/v1/auth/me` — returns active operator/user context (works in both `AUTH_MODE=demo` and `AUTH_MODE=jwt`).
  - `POST /api/v1/auth/login` & `POST /api/v1/auth/register` — enabled when `AUTH_MODE=jwt`; return `404` when `AUTH_MODE=demo`.
  - **Response (`AuthTokenOut`)**: Flat fields `{ access_token, token_type, user_id, factory_id, role, name, email }`.
- **Frontend Client**: `frontend/src/app/AuthProvider.tsx` normalizes both flat (`data.user_id`) and nested (`data.user.user_id`) user payloads and stores `access_token` in `localStorage` (`optigrade_access_token`) for `Authorization: Bearer <token>`.

---

## 3. Core API Contract Mapping

| Module | Method & Endpoint | Request Notes | Response Normalization in `frontend/src/lib/api/services.ts` |
| :--- | :--- | :--- | :--- |
| Health | `GET /health` | No auth | Status & dependency check |
| Dashboard | `GET /api/v1/dashboard/overview` | — | Flattens `kpis.*`; maps `recent_inspections[].defect_count`, `batch_trend`, and `line_camera_summary.lines` |
| Products | `GET /api/v1/products`, `POST /api/v1/products`, `PATCH /api/v1/products/{id}`, `DELETE /api/v1/products/{id}` | JSON body (`ProductCreate` / `ProductUpdate`) | Resolves relative `reference_images[].image_url` via `resolveMediaUrl` |
| Reference Images | `POST /api/v1/products/{id}/reference-images` | Multipart FormData field **`images`** (`UploadFile`), `image_type`, `angle_label` | Extracts `ReferenceImageOut` and resolves `image_url` |
| Batches | `GET /api/v1/batches`, `POST /api/v1/batches` | Pagination & filters | Standard `ApiEnvelope<Batch[]>` |
| Inspections | `POST /api/v1/inspections`, `GET /api/v1/inspections`, `GET /api/v1/inspections/{id}`, `POST /api/v1/inspections/{id}/review`, `GET /api/v1/inspections/{id}/root-cause` | Multipart `image` + `product_id` for creation | Guarantees `defects: []` on summary rows; maps `possible_contributing_factors` -> `factors` & `status: available` -> `ready` |
| Analytics | `GET /api/v1/analytics/defects`, `GET /api/v1/analytics/predictive-quality` | Optional `product_id`, `date_from`, `date_to` | Maps `defect_trend` -> `defect_trends`, `common_categories` -> `defect_categories`, object `severity_distribution` -> array; formats `uncertainty` & `training_data_range` |
| Reports | `POST /api/v1/reports`, `GET /api/v1/reports/{report_id}` | Requires **`report_type`** (`"inspection"` \| `"summary"`), `inspection_id?`, and `filters` | Auto-infers `report_type` and ISO UTC date bounds; resolves `download_url` with `API_ORIGIN` |
| Quality Rules | `GET /api/v1/settings/quality-rules`, `PATCH /api/v1/settings/quality-rules` | `PATCH` body wrapped in **`{ rules: { ... } }`** | Unwraps `{ id, version, active_from, rules }` and translates `fail_on_critical_defect` / `manual_review_on_unknown_anomaly` |
| Model Readiness | `GET /api/v1/models/readiness` | — | Lists all 6 manufacturing product families with real `patchcore_readiness`, `yolo_readiness`, `local_image_count`, and `limitations` |

---

## 4. Video Inspection Workflow (`/api/v1/videos`)

1. **Upload Video**: `POST /api/v1/videos`
   - Multipart FormData: `video` (`.mp4`, `.avi`, `.mov`, max 250 MB backend limit), `product_family` (`metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging`), optional `product_id`, `batch_id`, `product_profile`, `camera_view`, `auto_start`.
   - Returns `201 VideoUploadOut` with `video_id`, metadata, `status: UPLOADED | QUEUED`.
2. **Start Processing**: `POST /api/v1/videos/{video_id}/start`
   - Returns `202 VideoStartOut` (`QUEUED`) and runs OpenCV frame sampling, IoU/centroid tracking, YOLO26s ONNX object detection, PatchCore inference (where family/profile is calibrated), explainable quality scoring, and ReportLab PDF generation asynchronously.
3. **Poll Progress & Results**: `GET /api/v1/videos/{video_id}`
   - Returns `VideoInspectionDetailOut` including `status` (`UPLOADED`, `QUEUED`, `PROCESSING`, `COMPLETED`, `PARTIALLY_COMPLETED`, `FAILED`), `progress_percent`, `frames_inspected`, counts (`passed_count`, `failed_count`, `manual_review_count`), `report_download_url`, and `products[]` (`TrackedProductOut`).
4. **Tracked Products & PDF Report**:
   - `GET /api/v1/videos/{video_id}/products` and `GET /api/v1/videos/{video_id}/products/{tracking_label}`
   - `GET /api/v1/videos/{video_id}/report` -> returns signed `download_url` for the generated PDF report (`application/pdf`).

---

## 5. Honest Model Limitations

- **YOLO26s ONNX** is a COCO pretrained general object detector; it is exposed for object localization/detection and never fabricated as defect classification when defect-specific weights are absent.
- **PatchCore WideResNet50-2** requires valid normal-reference memory banks per product family/view. Uncalibrated or missing profiles default honestly to `MANUAL_REVIEW` with null quality score rather than fabricated numerical scores.

---

## 6. Startup, Migration, and Test Commands

```powershell
# 1. Database migration check (backend/)
cd backend
alembic upgrade head

# 2. Start FastAPI backend
uvicorn app.main:app --host 127.0.0.1 --port 8000

# 3. Start React frontend (frontend/)
cd frontend
npm run dev

# 4. Run test suites & build
cd backend; pytest -q
cd ai-model; pytest -q
cd frontend; npm test; npm run build
```
