# 08 — Database Design (`PROPOSED`)

> **Owner**: Developer 1 — Shoaib Pathan (Backend & Database) *(Legacy draft superseded by [docs/backend/BACKEND_ARCHITECTURE.md](backend/BACKEND_ARCHITECTURE.md) and [docs/shared/API_CONTRACT.md](shared/API_CONTRACT.md))*  
> **Status**: `PROPOSED` (No database or ORM models implemented yet)

---

## 1. Design Goals

- Persist every product inspection, detected defect localization, overall quality score, `PASS`/`FAIL` verdict, and generated inspection report.
- Support fast querying for the Dashboard KPIs and Inspection History filters.
- Work seamlessly on **SQLite** for rapid 24-hour hackathon MVP while remaining portable to **PostgreSQL**.

---

## 2. Proposed Entity-Relationship Overview

```text
Products (1) ────────< (N) Inspections (1) ────────< (N) DefectResults
                                │
                                └──────── (1) InspectionReports
```

---

## 3. Proposed Tables & Fields

### Table 1: `products` (`PROPOSED`)
Represents a product type, batch item, or inspected unit metadata.

| Field | Proposed Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` / `UUID` | Primary Key | Unique product record identifier |
| `product_code` | `VARCHAR(64)` | Nullable, Indexed | Optional SKU / part number (e.g., `PART-A102`) |
| `product_name` | `VARCHAR(128)` | Not Null | Human-readable product name |
| `category` | `VARCHAR(64)` | Nullable | Material or component type (e.g., `metal_sheet`, `casing`) |
| `batch_number` | `VARCHAR(64)` | Nullable | Optional manufacturing batch identifier |
| `created_at` | `DATETIME` | Not Null, Default UTC Now | Record creation timestamp |

---

### Table 2: `inspections` (`PROPOSED`)
Represents a single quality inspection run on an uploaded or camera-captured image.

| Field | Proposed Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` / `UUID` | Primary Key | Unique inspection identifier |
| `product_id` | `FK -> products.id` | Nullable (or default generic product) | Associated product metadata |
| `source_type` | `VARCHAR(16)` | Not Null (`upload` / `camera`) | How the image was acquired |
| `original_image_path` | `VARCHAR(512)` | Not Null | Stored path/URL to original image |
| `annotated_image_path` | `VARCHAR(512)` | Nullable | Stored path/URL to defect-highlighted image |
| `image_width` | `INTEGER` | Nullable | Image width in pixels |
| `image_height` | `INTEGER` | Nullable | Image height in pixels |
| `quality_score` | `FLOAT` | Not Null (`0.0` to `100.0`) | Calculated product quality score |
| `status` | `VARCHAR(16)` | Not Null (`PASS` / `FAIL`) | Final automated quality verdict |
| `total_defects` | `INTEGER` | Not Null, Default `0` | Count of detected defects |
| `inference_time_ms` | `FLOAT` | Nullable | AI inference duration in milliseconds |
| `model_version` | `VARCHAR(64)` | Nullable | Identifier of AI model weights used |
| `notes` | `TEXT` | Nullable | Optional operator notes |
| `created_at` | `DATETIME` | Not Null, Default UTC Now | Inspection timestamp |

---

### Table 3: `defect_results` (`PROPOSED`)
Stores individual defects detected during an inspection.

| Field | Proposed Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` / `UUID` | Primary Key | Unique defect detection ID |
| `inspection_id` | `FK -> inspections.id` | Not Null, Cascade Delete | Parent inspection |
| `defect_type` | `VARCHAR(64)` | Not Null | Class label (`scratch`, `crack`, `dent`, `hole`, `other`) |
| `confidence` | `FLOAT` | Not Null (`0.0` to `1.0`) | Model detection confidence |
| `severity` | `VARCHAR(16)` | Not Null (`low` / `medium` / `high`) | Derived severity level |
| `bbox_x1` | `FLOAT` | Not Null | Bounding box left coordinate |
| `bbox_y1` | `FLOAT` | Not Null | Bounding box top coordinate |
| `bbox_x2` | `FLOAT` | Not Null | Bounding box right coordinate |
| `bbox_y2` | `FLOAT` | Not Null | Bounding box bottom coordinate |
| `area_ratio` | `FLOAT` | Nullable | Defect box area divided by total image area |
| `penalty_points` | `FLOAT` | Nullable | Score deduction attributed to this defect |

---

### Table 4: `inspection_reports` (`PROPOSED`)
Stores generated report metadata and summary payload.

| Field | Proposed Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` / `UUID` | Primary Key | Unique report ID |
| `inspection_id` | `FK -> inspections.id` | Unique, Not Null | Linked inspection record |
| `report_code` | `VARCHAR(64)` | Unique, Not Null | Human-friendly report code (e.g., `RPT-20261218-0001`) |
| `summary_text` | `TEXT` | Not Null | Automated natural-language quality summary |
| `report_json` | `TEXT` / `JSON` | Not Null | Structured snapshot of full report data |
| `report_file_path` | `VARCHAR(512)` | Nullable | Path to exported PDF/HTML file in `reports/` |
| `generated_at` | `DATETIME` | Not Null, Default UTC Now | Timestamp of report generation |

---

## 4. Data Flow Summary

1. **Upload / Capture**: Backend saves image → creates `products` link (or uses provided product fields) → creates `inspections` row (`pending` or immediately after inference).
2. **AI Output**: Each detected object creates one `defect_results` row linked via `inspection_id`.
3. **Scoring & Verdict**: Backend computes `quality_score` and `status` (`PASS` / `FAIL`) and updates `inspections`.
4. **Report Generation**: Backend builds structured summary + optional file export and inserts into `inspection_reports`.
5. **History & Analytics**: Dashboard queries `inspections` aggregated counts (`PASS` vs `FAIL`, average quality score) and joins `defect_results` for detail views.
