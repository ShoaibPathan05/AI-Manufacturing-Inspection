# 17 — Final Technical Demo Script

> **Ownership**: Shared (`Developer 1 — Shoaib Pathan` & `Developer 2 — Frontend Developer`)  
> **Important**: Everything below describes the **planned** technical demonstration workflow. Do not claim any step as working until verified end-to-end in `docs/13_TESTING.md`.

---

## 1. Pre-Demo Checklist (30 Minutes Before Judging)

- [ ] Backend server running cleanly and `GET /api/health` verified (`[PLANNED]`).
- [ ] Frontend application running in browser (`[PLANNED]`).
- [ ] Pre-tested sample images ready (at least 1 clean `PASS` product image and 2+ defective `FAIL` images showing scratches, cracks, dents, or holes) (`[PLANNED]`).
- [ ] Live webcam tested for Camera Capture step (with upload fallback ready in case venue lighting/camera permission fails) (`[PLANNED]`).

---

## 2. Planned 9-Step Live Technical Demo Workflow

| Step | Demo Action | What Judges Should See | Implementation Status |
| :--- | :--- | :--- | :--- |
| **1** | **Open the application** | Clean Home/Dashboard showing KPIs, recent inspections, and Upload / Camera entry points. | `[PLANNED]` |
| **2** | **Upload or capture a product image** | Upload a sample manufacturing image (or capture a live photo via Camera Capture screen) and preview it. | `[PLANNED]` |
| **3** | **Start inspection** | Click **Run Inspection**; processing indicator shows active analysis. | `[PLANNED]` |
| **4** | **Show AI detection** | System finishes analysis and transitions to Results view with detected defect count and inference time. | `[PLANNED]` |
| **5** | **Highlight defect locations** | Annotated product image renders crisp bounding boxes around every detected defect region. | `[PLANNED]` |
| **6** | **Show classification** | Defect breakdown table displays predicted class (`scratch`, `crack`, `dent`, `hole`, etc.), confidence %, and severity. | `[PLANNED]` |
| **7** | **Display quality score** | Numeric Quality Score (`0–100`) visually displayed on gauge/bar with clear scoring explanation. | `[PLANNED]` |
| **8** | **Display PASS/FAIL** | Prominent green `PASS` or red `FAIL` verdict badge matching score/critical-defect rules. | `[PLANNED]` |
| **9** | **Generate and view inspection report** | Open the automated Inspection Report view (showing timestamp, report ID, annotated image, defects, score, verdict) and verify entry in Inspection History. | `[PLANNED]` |

---

## 3. Demo Division Among the 2 Developers

- **Developer 1 (Shoaib Pathan — Backend, DB & AI/ML Integration)**: Explains the REST API pipeline, quality score (0–100) + PASS/FAIL/MANUAL_REVIEW logic, database persistence, PDF report generation, and AI/ML integration pipeline (verified once tested).
- **Developer 2 (Frontend Developer)**: Navigates the web UI, runs upload/camera capture, highlights overlays, history, and report viewer.
