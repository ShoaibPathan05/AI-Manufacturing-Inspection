# 02 — Project Overview

> **Project**: AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System (PS25)  
> **Document Type**: Shared Reference

---

## 1. Project Objectives

1. Build an accessible web-based inspection interface supporting both **image upload** and **live camera capture**.
2. Integrate a Computer Vision model capable of **detecting, localizing, and classifying** surface defects on manufactured products.
3. Translate raw model detections into an actionable **Quality Score (0–100)** and a clear **PASS / FAIL** status.
4. Store inspection records in a database and generate **automated inspection reports** for traceability.
5. Deliver a reliable, verifiable end-to-end MVP within the **24-hour hackathon** window using a coordinated **2-developer** team (`Developer 1 — Shoaib Pathan` & `Developer 2 — Frontend Developer`).

---

## 2. Target Users

| User Persona | Primary Use Case |
| :--- | :--- |
| **Quality Control (QC) Inspector** | Captures or uploads product photos on the shop floor to quickly verify PASS/FAIL status and inspect highlighted defects. |
| **Manufacturing Line Supervisor** | Reviews inspection history, monitors defect types, and inspects quality score trends to adjust upstream machinery. |
| **QA / Audit Engineer** | Downloads or views automated inspection reports containing timestamps, defect breakdowns, and visual evidence. |

---

## 3. End-to-End System Workflow

1. **Acquire Image**: Operator opens the web application and either uploads a product image or captures one via camera.
2. **Submit for Inspection**: Frontend sends the image (and optional product metadata) to the Backend API.
3. **AI Inference**: Backend forwards the preprocessed image to the AI/ML module (`ai-model/`).
4. **Detect & Classify**: AI model outputs bounding boxes, defect classes, and confidence scores.
5. **Score & Decide**: Backend computes the `0–100` quality score and applies the `PASS` / `FAIL` rule.
6. **Persist & Report**: Backend stores the inspection, detected defects, and generated report record in the database.
7. **Visualize Results**: Frontend renders the annotated product image, defect table, quality score gauge, `PASS`/`FAIL` badge, and inspection report view.

---

## 4. System Inputs & Outputs

### Inputs
- Product image (`.jpg`, `.jpeg`, `.png`, `.webp` via file upload or camera snapshot).
- Optional metadata: Product name/SKU, batch ID, or inspection notes.

### Outputs
- Annotated image / bounding box coordinates highlighting defect locations.
- List of detected defects (defect class, confidence score, bounding box, severity).
- Numeric **Quality Score** (`0–100`).
- **Inspection Verdict**: `PASS` or `FAIL`.
- Persistent **Inspection History** entry and structured **Inspection Report**.

---

## 5. Expected Benefits

- **Speed**: Inspection results returned in seconds per image instead of manual visual review.
- **Consistency**: Standardized scoring eliminates subjective operator-to-operator variance.
- **Visual Explainability**: Bounding boxes show *where* and *why* a part failed inspection.
- **Auditability**: Every inspection produces a timestamped digital record and report.

---

## 6. Project Scope

### In Scope (Hackathon)
- Single-image upload and webcam/browser camera capture.
- Surface defect detection, localization, and classification for supported dataset classes.
- Quality score (0–100), PASS/FAIL verdict, inspection history, and report generation/viewing.

### Out of Scope (Hackathon)
- Direct PLC / robotic conveyor-arm hardware actuation.
- Multi-camera high-speed industrial GigE Vision streaming.
- Full enterprise ERP/MES integration or multi-tenant user authentication (unless added later as P2).
