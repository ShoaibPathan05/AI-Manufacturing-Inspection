# VIDEO_INSPECTION_FRONTEND_INTEGRATION.md

> **Target**: Developer 2 (Frontend Developer)  
> **Backend Base URL**: `http://127.0.0.1:8000/api/v1` (OpenAPI: `backend/openapi.json` — `53` paths, `167` schemas)  
> **Change Scope**: Replace live webcam capture (`getUserMedia` / `source=webcam`) on the main inspection screen with uploaded conveyor-belt video inspection (`MP4`, `AVI`, `MOV`).

---

## 1. Required Frontend Changes

### Remove / Deprecate
1. Remove live webcam capture (`navigator.mediaDevices.getUserMedia`) from the main inspection screen.
2. Do **not** submit `source="webcam"` for new conveyor-belt inspections (legacy `POST /api/v1/inspections` remains available for single-image uploads).

### Reuse Existing Components
- Authentication header (`Authorization: Bearer <token>` when `AUTH_MODE=jwt`; automatic in `AUTH_MODE=demo`).
- Product family selector (`GET /api/v1/product-families` & `GET /api/v1/models/readiness`).
- Signed local media retrieval (`<img src="...">` / download link directly using backend-issued `crop_image_url`, `annotated_image_url`, `heatmap_image_url`, `report_download_url`).
- Standard response envelope `{ "data": ..., "meta": { "request_id": "..." } }` and error envelope `{ "error": { "code", "message" }, "request_id": "..." }`.

### Add New Components
1. **Video Upload Component**:
   - Accept `.mp4`, `.avi`, `.mov` (max `250 MB`).
   - Show upload progress bar (`axios` / `XMLHttpRequest` `onUploadProgress`).
   - Product family dropdown (`metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging`) and optional `product_id` / `batch_id`.
2. **Start Inspection & Processing Progress**:
   - Trigger `POST /api/v1/videos/{video_id}/start` (or pass `auto_start=true` during upload).
   - Poll `GET /api/v1/videos/{video_id}` every `1–2s` until `status` is `COMPLETED`, `PARTIALLY_COMPLETED`, or `FAILED`.
   - Display `progress_percent` (`0–100`), `sampled_frames`, `total_products_detected`, and `status`.
3. **Video-Level Inspection Summary**:
   - Video metadata: `original_filename`, `width x height`, `fps`, `duration_seconds`, `sampled_frames`, `frames_inspected`.
   - Product counts: `total_products_detected`, `passed_count`, `failed_count`, `manual_review_count`, `tracking_failures_count`.
   - Download PDF button using `report_download_url` (or `GET /api/v1/videos/{video_id}/report`).
4. **Product Gallery & Defect Gallery**:
   - Grid of tracked products (`PRODUCT-0001`, `PRODUCT-0002`, ...) showing `crop_image_url`, `quality_score`, `anomaly_score`, `decision` badge (`PASS` / `FAIL` / `MANUAL_REVIEW`), and `best_timestamp_sec`.
   - Defect gallery filtering products where `decision !== "PASS"` or `annotated_image_url` / `heatmap_image_url` is non-null.
5. **Individual Product Detail Drawer / Modal**:
   - Show `crop_image_url`, `annotated_image_url` (if YOLO detections exist), `heatmap_image_url` (if PatchCore ran).
   - Show `quality_score` (`0–100` or `null`), `anomaly_score`, `detection_confidence`, `severity`, `explanation`, `scoring_breakdown`, and `model_info`.
   - If `quality_score === null`, display `"NOT ENOUGH EVIDENCE — MANUAL REVIEW"` rather than `0`.

---

## 2. Video Inspection API Contracts

### 2.1 Upload Video
- **Endpoint**: `POST /api/v1/videos`
- **Content-Type**: `multipart/form-data`
- **Form Fields**:
  - `video` (file, required): `.mp4`, `.avi`, or `.mov` (max 250 MB)
  - `product_family` (string, optional, default `"electronic_pcbs"`)
  - `product_profile` (string, optional, e.g. `"visa_pcb1"`, `"btad_01"`, `"visa_capsules"` — enables matching calibrated PatchCore memory bank)
  - `camera_view` (string, optional, e.g. `"top_down"`)
  - `product_id` (UUID string, optional)
  - `batch_id` (UUID string, optional)
  - `auto_start` (boolean, optional, default `false`)
- **Response (`201 Created`)**:
```json
{
  "data": {
    "video_id": "f121bad5-7b55-4032-a61f-b9373a85da5c",
    "status": "UPLOADED",
    "original_filename": "conveyor_run.mp4",
    "content_type": "video/mp4",
    "file_size_bytes": 1048576,
    "width": 1280,
    "height": 720,
    "fps": 25.0,
    "total_frames": 250,
    "duration_seconds": 10.0,
    "product_family": "electronic_pcbs",
    "status_url": "/api/v1/videos/f121bad5-7b55-4032-a61f-b9373a85da5c",
    "start_url": "/api/v1/videos/f121bad5-7b55-4032-a61f-b9373a85da5c/start",
    "created_at": "2026-12-19T01:30:00Z"
  },
  "meta": { "request_id": "req-1234" }
}
```

### 2.2 Start Video Processing
- **Endpoint**: `POST /api/v1/videos/{video_id}/start`
- **Response (`202 Accepted`)**:
```json
{
  "data": {
    "video_id": "f121bad5-7b55-4032-a61f-b9373a85da5c",
    "status": "QUEUED",
    "progress_percent": 0.0,
    "status_url": "/api/v1/videos/f121bad5-7b55-4032-a61f-b9373a85da5c"
  },
  "meta": { "request_id": "req-1235" }
}
```

### 2.3 Get Video Status, Progress & All Tracked Products
- **Endpoint**: `GET /api/v1/videos/{video_id}`
- **Response (`200 OK`)**: Returns `VideoInspectionDetailOut` containing video metadata, `status` (`UPLOADED | QUEUED | PROCESSING | COMPLETED | PARTIALLY_COMPLETED | FAILED`), `progress_percent`, counts, `report_download_url`, `summary`, and `products[]` (each with `tracking_label`, `first_timestamp_sec`, `last_timestamp_sec`, `best_timestamp_sec`, `bbox`, `quality_score`, `anomaly_score`, `decision`, `explanation`, `scoring_breakdown`, `model_info`, `crop_image_url`, `annotated_image_url`, `heatmap_image_url`).

### 2.4 List Videos / Products / Single Product / Report
- `GET /api/v1/videos?page=1&page_size=20` — Paginated list of video inspection jobs.
- `GET /api/v1/videos/{video_id}/products` — List all tracked products for a video.
- `GET /api/v1/videos/{video_id}/products/{tracking_label}` — Single tracked product detail (e.g. `PRODUCT-0001`).
- `GET /api/v1/videos/{video_id}/report` — Video-level summary and signed PDF `download_url`.

---

## 3. All 10 Frontend Screens Endpoint Map
1. **Dashboard**: `GET /api/v1/dashboard/overview`, `GET /api/v1/product-families`, `GET /api/v1/models/readiness`, `GET /api/v1/models/profiles/status`
2. **Video Upload & Inspection**: `POST /api/v1/videos`, `POST /api/v1/videos/{video_id}/start`
3. **Processing Progress**: Poll `GET /api/v1/videos/{video_id}` (`status`, `progress_percent`, `sampled_frames`, `total_products_detected`)
4. **Product Gallery**: `GET /api/v1/videos/{video_id}/products` (`crop_image_url`, `quality_score`, `decision`, `best_timestamp_sec`)
5. **Defect Gallery**: Filter `products[]` where `decision !== "PASS"` or `annotated_image_url` / `heatmap_image_url` is present
6. **Product Details**: `GET /api/v1/videos/{video_id}/products/{tracking_label}` (`explanation`, `scoring_breakdown`, `model_info`, signed image URLs)
7. **Inspection History**: `GET /api/v1/inspections`, `GET /api/v1/videos`
8. **Human Review**: `POST /api/v1/inspections/{inspection_id}/review`, `GET /api/v1/inspections/{inspection_id}/reviews`
9. **Analytics**: `GET /api/v1/analytics/defects`, `GET /api/v1/analytics/predictive-quality`, `GET /api/v1/settings/quality-rules`
10. **PDF Report Viewer**: `GET /api/v1/videos/{video_id}/report`, `GET /api/v1/reports` (`download_url`)

---

## 4. Error Handling
- `400 INVALID_FILE_TYPE` / `EMPTY_FILE` / `CORRUPTED_VIDEO` — Show validation error banner and prompt user to upload a valid `.mp4`, `.avi`, or `.mov`.
- `413 PAYLOAD_TOO_LARGE` — File exceeds 250 MB limit.
- `404 RESOURCE_NOT_FOUND` — Unknown `video_id` or `tracking_label`.
- When `model_info.inference_status === "unavailable"` or `decision === "MANUAL_REVIEW"`, display a clear "Manual Review Required (Model Unavailable / Insufficient Reference Data)" badge.
