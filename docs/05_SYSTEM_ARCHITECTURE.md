# 05 — System Architecture

> **Ownership**: Shared (`Developer 1 — Shoaib Pathan` & `Developer 2 — Frontend Developer`)  
> **Status**: `PROPOSED` Architecture Blueprint

---

## 1. End-to-End System Flow

```text
[1] Product Image Upload / Camera Capture (Browser)
        │
        ▼
[2] Frontend Web Application (Developer 2)
        │  POST /api/inspect (multipart/form-data)
        ▼
[3] Backend REST API (Developer 1 — Shoaib Pathan)
        │  Validate & store image → Invoke AI Inference
        ▼
[4] AI/ML Computer Vision Module (Developer 1 Integration)
        ├── Image Preprocessing
        ├── Defect Detection & Localization (bounding boxes)
        └── Defect Classification (class label + confidence)
        │
        ▼  Structured Detections JSON
[5] Backend Processing Engine (Developer 1 — Shoaib Pathan)
        ├── Quality Score Calculation (0–100)
        ├── PASS / FAIL Decision Logic
        ├── Persist Records in Database
        └── Generate Automated Inspection Report
        │
        ▼  Inspection Result JSON
[6] Frontend Dashboard & Results View (Developer 2)
        ├── Annotated Image Overlay (highlighted defect locations)
        ├── Defect Breakdown & Classification
        ├── Quality Score & PASS/FAIL Display
        └── Inspection History & Report Viewer
```

---

## 2. Component Responsibilities

### A. Frontend Layer (`frontend/` — Developer 2)
- Captures images via drag-and-drop upload or browser `MediaDevices.getUserMedia()` camera feed.
- Displays processing indicators while inference runs.
- Renders original/annotated product images with interactive or SVG/Canvas defect bounding boxes.
- Displays Quality Score (`0–100`), `PASS`/`FAIL` status badge, defect details, Inspection History, and Inspection Reports.

### B. Backend & Database Layer (`backend/` — Developer 1 — Shoaib Pathan)
- Exposes REST API endpoints for inspection submission, history retrieval, and report retrieval/download.
- Validates uploaded file type/size and persists original/annotated images safely.
- Calls the AI/ML inference interface (`ai-model/`) cleanly through a dedicated service wrapper.
- Executes deterministic **Quality Score** calculation and **PASS/FAIL** decision rules.
- Persists `Products`, `Inspections`, `DefectResults`, and `InspectionReports` in the database.
- Generates structured inspection reports (`JSON` / `HTML` / `PDF`).

### C. AI/ML & Computer Vision Layer (`ai-model/` — Integrated by Developer 1 — Shoaib Pathan)
- Loads trained or pretrained defect detection model weights once at startup (or via service module) to avoid per-request reload latency.
- Preprocesses incoming images (color space conversion, resizing, EXIF normalization).
- Runs defect detection, localization (bounding boxes), and classification.
- Returns normalized, backend-ready detection dictionaries (no UI or DB coupling).

---

## 3. Proposed Integration Points & Contracts

### Integration Point 1: Frontend ↔ Backend (`HTTP/REST + JSON`)
- Frontend sends `multipart/form-data` image payloads to Backend API.
- Backend serves static/media URLs (or base64/URL references) for original and annotated images alongside structured inspection JSON.
- Contract documented in [09_API_DOCUMENTATION.md](09_API_DOCUMENTATION.md) and [backend/API_INTEGRATION.md](backend/API_INTEGRATION.md).

### Integration Point 2: Backend ↔ AI/ML Module (`Python Function Contract` or `Internal Service`)
Proposed Python interface between Backend (`backend/`) and AI/ML module (`ai-model/`, coordinated by Developer 1 — Shoaib Pathan):

```json
{
  "image_width": 1280,
  "image_height": 720,
  "inference_time_ms": 142.5,
  "defects": [
    {
      "defect_type": "scratch",
      "confidence": 0.89,
      "bbox": { "x1": 120, "y1": 210, "x2": 340, "y2": 265 },
      "area_ratio": 0.013,
      "severity": "medium"
    }
  ]
}
```
> *Note: Exact `bbox` coordinate convention (normalized `0.0–1.0` per `docs/shared/API_CONTRACT.md`) and final `defect_type` taxonomy must be confirmed between Developer 1 (Shoaib Pathan) and Developer 2 (Frontend Developer), with actual AI/ML behavior requiring later technical verification.*

---

## 4. Proposed Quality Scoring & PASS/FAIL Logic (Starter Design)

To ensure transparency and explainability:
- Start from base score `100`.
- Deduct penalty points per detected defect weighted by **defect class severity**, **confidence**, and optionally **affected area ratio**.
- Clamp final score to `[0, 100]`.
- Example decision rule (`PROPOSED`):
  - `FAIL` if `quality_score < PASS_SCORE_THRESHOLD` (e.g., `75`) **OR** if any critical defect (e.g., `crack` or `hole` above critical confidence/size threshold) is detected.
  - Otherwise `PASS`.
