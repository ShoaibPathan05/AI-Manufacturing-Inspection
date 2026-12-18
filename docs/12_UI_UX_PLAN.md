# 12 — UI / UX Plan

> **Owner**: Developer 2 (Frontend Developer) *(corrected from legacy Developer 3 numbering)*  
> **Status**: `PLANNED` (UI not yet implemented)

---

## 1. Design Principles

- **Industrial Clarity**: Clean, high-contrast layout suitable for factory QC stations (clear `PASS` green / `FAIL` red visual indicators).
- **Speed to Inspect**: Users should reach upload or camera capture within 1 click from the Dashboard.
- **Visual Explainability**: Annotated defect bounding boxes must be crisp, color-coded by defect class, and legible on both desktop and tablet screens.
- **Responsive Design**: Usable on standard laptops (`1280×800+`) and mobile/tablet viewports for live camera demos.

---

## 2. Planned Pages & User Flows

### 1. Home / Dashboard (`/`)
- Summary KPI cards: Total Inspections, Pass Rate (%), Fail Count, Average Quality Score.
- Quick-action buttons: **Upload Image for Inspection** and **Capture via Camera**.
- Recent inspections feed with quick links to Results / Reports.

### 2. Image Upload (`/inspect/upload`)
- Drag-and-drop & file picker supporting `.jpg`, `.jpeg`, `.png`, `.webp`.
- Image preview before submission.
- Optional product metadata inputs (`Product Name`, `Product Code / SKU`, `Batch Number`).
- Client-side file type and size validation before upload.

### 3. Camera Capture (`/inspect/camera`)
- Live webcam preview using `navigator.mediaDevices.getUserMedia`.
- Camera selector (if multiple cameras exist) and **Capture Snapshot** button.
- Retake / Confirm & Inspect actions.
- Clear fallback UI & instructions if camera permissions are denied or unavailable.

### 4. Inspection Processing (Overlay / State View)
- Shown immediately after submitting an uploaded or captured image.
- Step/status feedback: *Uploading image → Running AI defect detection → Computing quality score & report*.
- Graceful retry/error banner if the backend or AI service fails.

### 5. Inspection Results (`/inspections/:id`)
- **Primary Visual Panel**: Product image with defect bounding-box overlays (toggleable Original vs. Annotated view) and color-coded legend.
- **Verdict & Score Panel**: Large `PASS` / `FAIL` badge and `0–100` Quality Score gauge/progress bar.
- **Detected Defects Table**: Defect type, confidence %, severity badge, and bounding box / area info.
- Action buttons: **View Inspection Report**, **Inspect Another Product**.

### 6. Inspection History (`/history`)
- Searchable, filterable table of past inspections.
- Filters: `PASS` / `FAIL` status, defect category, product name/code.
- Thumbnail preview, timestamp, quality score, defect count, and link to detail/report.

### 7. Inspection Report (`/reports/:id`)
- Clean, audit-ready report layout displaying:
  - Report Code (`RPT-...`) & inspection timestamp
  - Product metadata & acquisition method (`upload` / `camera`)
  - Annotated product image
  - Quality Score (`0–100`), threshold, and `PASS`/`FAIL` verdict
  - Detailed defect table & automated summary text
- **Download / Print Report** button (`window.print()` / PDF download endpoint).
