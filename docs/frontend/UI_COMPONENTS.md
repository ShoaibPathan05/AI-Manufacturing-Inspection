# UI Components & Integration Inventory (`PROPOSED`)

- **Owner**: Developer 2 — Frontend Developer *(corrected from legacy Developer 3 numbering)*
- **Progress Status**: `PLANNED`

---

## 1. Objectives

Maintain a clean, non-duplicated inventory of reusable UI components, page views, and the exact API endpoints each component consumes.

---

## 2. Planned Component Inventory

| Component | Screen(s) | Purpose | API Dependency | Status |
| :--- | :--- | :--- | :--- | :--- |
| `AppLayout` / `Navbar` | All | Top/side navigation, system health status indicator | `GET /api/health` | `PLANNED` |
| `KpiSummaryCards` | Dashboard | Displays total inspections, pass rate, fail count, avg score | `GET /api/dashboard/summary` | `PLANNED` |
| `ImageUploadZone` | Image Upload | Drag-and-drop image picker, validation, preview, metadata form | `POST /api/inspect` | `PLANNED` |
| `CameraCapturePanel` | Camera Capture | Live webcam stream, snapshot capture, retake, upload Blob | `POST /api/inspect` | `PLANNED` |
| `InspectionLoader` | Processing State | Step-by-step inspection progress indicator & error retry | — | `PLANNED` |
| `DefectOverlayViewer` | Results, Report | Renders image + scaled bounding boxes (`bbox`) + class legend + Original/Annotated toggle | `GET /api/inspections/{id}` | `PLANNED` |
| `QualityScoreCard` | Results, Report | Visual `0–100` score gauge + prominent `PASS`/`FAIL` badge | `GET /api/inspections/{id}` | `PLANNED` |
| `DefectDetailsTable` | Results, Report | Tabular breakdown of defect class, confidence %, severity, penalty | `GET /api/inspections/{id}` | `PLANNED` |
| `HistoryFilterTable` | History, Dashboard | Searchable/filterable inspection records table | `GET /api/inspections` | `PLANNED` |
| `InspectionReportView` | Report Viewer | Printable/downloadable formal inspection report layout | `GET /api/reports/{id}`, `/download` | `PLANNED` |

---

## 3. Tasks

- [ ] Build shared UI primitives (`StatusBadge`, `Card`, `Modal/Alert`) first to prevent duplicated styles.
- [ ] Build central API service layer (`frontend/src/services/api.js` or `.ts`) so no component hardcodes `fetch` URLs.
- [ ] Verify bounding-box scaling formula against actual image aspect ratios.

---

## 4. Dependencies & Acceptance Criteria

- **Dependencies**: API contracts in [../09_API_DOCUMENTATION.md](../09_API_DOCUMENTATION.md).
- **Acceptance Criteria**:
  - [ ] Every component renders cleanly with empty data, mock data, and live API responses.
  - [ ] Defect class colors/badges map cleanly to `11_DEFECT_CLASSIFICATION.md`.
