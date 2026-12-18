# 09 — API Documentation (`PROPOSED`)

> **Owner**: Developer 1 — Shoaib Pathan (Backend & Database) *(Legacy draft superseded by [docs/shared/API_CONTRACT.md](shared/API_CONTRACT.md))*  
> **Consumers**: Developer 2 (Frontend Developer), Developer 1 (AI/ML integration payload alignment)  
> **Status**: `PROPOSED` (Not yet implemented)

---

## Base URL (`PROPOSED`)
- Local Development: `http://localhost:8000/api`
- Static Media (uploaded/annotated images): `http://localhost:8000/media/...`

---

## Endpoint Summary

| Endpoint | Method | Purpose | Integration Owner | Status |
| :--- | :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Service, DB, and AI model readiness check | Dev 1 (Shoaib) | `PROPOSED` |
| `/api/inspect` | `POST` | Upload/capture image, run AI inspection, score, save & return result | Dev 1 (Shoaib) + Dev 2 (Frontend) | `PROPOSED` |
| `/api/inspections` | `GET` | List inspection history with optional filters | Dev 1 (Shoaib) + Dev 2 (Frontend) | `PROPOSED` |
| `/api/inspections/{id}` | `GET` | Fetch full details for one inspection | Dev 1 (Shoaib) + Dev 2 (Frontend) | `PROPOSED` |
| `/api/dashboard/summary` | `GET` | Aggregate KPIs (total, pass rate, fail count, defect breakdown) | Dev 1 (Shoaib) + Dev 2 (Frontend) | `PROPOSED` |
| `/api/reports/{inspection_id}` | `GET` | Fetch structured inspection report JSON | Dev 1 (Shoaib) + Dev 2 (Frontend) | `PROPOSED` |
| `/api/reports/{inspection_id}/download` | `GET` | Download generated report file (PDF/HTML) | Dev 1 (Shoaib) + Dev 2 (Frontend) | `PROPOSED` |

---

## 1. `GET /api/health` (`PROPOSED`)

- **Purpose**: Verify backend server, database connection, and AI model load status.
- **Response (`200 OK`)**:
```json
{
  "status": "ok",
  "database": "connected",
  "ai_model_loaded": true,
  "model_version": "proposed-v1"
}
```

---

## 2. `POST /api/inspect` (`PROPOSED`)

- **Purpose**: Accept an uploaded or camera-captured product image, run defect detection, compute quality score (0–100) and `PASS`/`FAIL` status, persist to DB, and generate report data.
- **Request**: `multipart/form-data`
  - `file` (required): Image file (`.jpg`, `.jpeg`, `.png`, `.webp`)
  - `source_type` (optional, default `"upload"`): `"upload"` or `"camera"`
  - `product_name` (optional, string): e.g. `"Steel Plate A1"`
  - `product_code` (optional, string): e.g. `"SKU-104"`
  - `batch_number` (optional, string): e.g. `"BATCH-09"`
- **Response (`201 Created` or `200 OK`)**:
```json
{
  "inspection_id": 1,
  "report_code": "RPT-20261218-0001",
  "product": {
    "product_name": "Steel Plate A1",
    "product_code": "SKU-104",
    "batch_number": "BATCH-09"
  },
  "source_type": "upload",
  "original_image_url": "/media/uploads/orig_1.jpg",
  "annotated_image_url": "/media/uploads/ann_1.jpg",
  "image_dimensions": { "width": 1280, "height": 720 },
  "quality_score": 68.5,
  "status": "FAIL",
  "pass_threshold": 75,
  "total_defects": 2,
  "inference_time_ms": 134.2,
  "defects": [
    {
      "id": 1,
      "defect_type": "scratch",
      "confidence": 0.91,
      "severity": "medium",
      "bbox": { "x1": 120, "y1": 200, "x2": 360, "y2": 245 },
      "penalty_points": 16.5
    },
    {
      "id": 2,
      "defect_type": "dent",
      "confidence": 0.84,
      "severity": "medium",
      "bbox": { "x1": 540, "y1": 410, "x2": 620, "y2": 490 },
      "penalty_points": 15.0
    }
  ],
  "created_at": "2026-12-18T11:30:00Z"
}
```
- **Error Responses**:
  - `400 Bad Request`: Unsupported file format, empty file, or unreadable image.
  - `413 Payload Too Large`: File exceeds `MAX_UPLOAD_SIZE_MB`.
  - `500 Internal Server Error`: AI inference failure or database write failure.

---

## 3. `GET /api/inspections` (`PROPOSED`)

- **Purpose**: Retrieve paginated inspection history.
- **Query Params**:
  - `status` (optional): `PASS` | `FAIL`
  - `defect_type` (optional): e.g., `scratch`, `crack`, `dent`, `hole`
  - `search` (optional): Match product name/code/report code
  - `limit` (optional, default `20`), `offset` (optional, default `0`)
- **Response (`200 OK`)**:
```json
{
  "total": 1,
  "items": [
    {
      "inspection_id": 1,
      "report_code": "RPT-20261218-0001",
      "product_name": "Steel Plate A1",
      "source_type": "upload",
      "quality_score": 68.5,
      "status": "FAIL",
      "total_defects": 2,
      "thumbnail_url": "/media/uploads/ann_1.jpg",
      "created_at": "2026-12-18T11:30:00Z"
    }
  ]
}
```

---

## 4. `GET /api/inspections/{id}` (`PROPOSED`)

- **Purpose**: Retrieve full inspection details including all bounding boxes and metadata.
- **Response**: Same structure as `POST /api/inspect` (`200 OK`), or `404 Not Found` if missing.

---

## 5. `GET /api/dashboard/summary` (`PROPOSED`)

- **Purpose**: Populate Home/Dashboard KPI cards and defect breakdowns.
- **Response (`200 OK`)**:
```json
{
  "total_inspections": 0,
  "pass_count": 0,
  "fail_count": 0,
  "pass_rate_percent": 0.0,
  "average_quality_score": 0.0,
  "defect_counts_by_type": {}
}
```

---

## 6. `GET /api/reports/{inspection_id}` & `GET /api/reports/{inspection_id}/download` (`PROPOSED`)

- **Purpose**: Retrieve structured report JSON for UI rendering, or download a generated PDF/HTML report.
- **Error Handling**: `404 Not Found` if `inspection_id` or report does not exist.
