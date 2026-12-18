# 06 — Features Specification

> **Project**: AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System (PS25)  
> **Document Type**: Shared Reference

---

## 1. Must-Have MVP Features (`P0`)

These features form the core hackathon deliverable and map directly to the PS25 problem statement:

| ID | Feature | Description | Primary Owner(s) |
| :--- | :--- | :--- | :--- |
| `MVP-01` | **Product Image Upload** | Upload `.jpg`/`.png`/`.webp` product images with preview and basic validation. | Developer 2, Developer 1 |
| `MVP-02` | **Live Camera Capture** | Capture product snapshot directly in the browser using webcam/device camera. | Developer 2 |
| `MVP-03` | **AI Defect Detection** | Run Computer Vision inference on product images to detect manufacturing defects *(later verification required)*. | Developer 1 |
| `MVP-04` | **Defect Localization** | Highlight exact defect regions on the product image (bounding boxes + labels). | Developer 1, Developer 2 |
| `MVP-05` | **Defect Classification** | Classify detected defects (scratches, cracks, dents, holes, other surface defects as supported by verified model). | Developer 1 |
| `MVP-06` | **Quality Score (0–100)** | Calculate a deterministic product quality score between 0 and 100 from detection results. | Developer 1 |
| `MVP-07` | **PASS / FAIL Decision** | Assign and clearly display an automated `PASS` or `FAIL` verdict. | Developer 1, Developer 2 |
| `MVP-08` | **Automated Inspection Report** | Generate a structured inspection report containing image, defects, score, verdict, and timestamp, viewable in UI. | Developer 1, Developer 2 |
| `MVP-09` | **Inspection History Persistence** | Store completed inspections in a database and display past inspections in the web app. | Developer 1, Developer 2 |

---

## 2. Important Features (`P1`)

Features that significantly improve usability, robustness, and demo polish:

| ID | Feature | Description | Primary Owner(s) |
| :--- | :--- | :--- | :--- |
| `IMP-01` | **Dashboard Summary KPIs** | Show total inspections, pass rate, fail count, and recent inspections on the Home Dashboard. | Developer 2, Developer 1 |
| `IMP-02` | **History Search & Filtering** | Filter past inspections by `PASS`/`FAIL` status, defect category, or date/product ID. | Developer 2, Developer 1 |
| `IMP-03` | **Downloadable Report Export** | Export inspection report as downloadable PDF or printable report view. | Developer 1, Developer 2 |
| `IMP-04` | **Processing & Error States** | Clear loading spinner/progress feedback during analysis and graceful errors for invalid images or camera failures. | Developer 2, Developer 1 |
| `IMP-05` | **Confidence & Severity Breakdown** | Show per-defect confidence score, bounding box dimensions, and severity level in results table. | Developer 1, Developer 2 |

---

## 3. Optional / Stretch Features (`P2`)

Only attempt after all `P0` and key `P1` features are verified end-to-end:

| ID | Feature | Description | Primary Owner(s) |
| :--- | :--- | :--- | :--- |
| `OPT-01` | **Batch Image Inspection** | Upload and inspect multiple product images in one batch with summary table. | Developer 1, Developer 2 |
| `OPT-02` | **Defect Analytics Charts** | Visual charts showing defect type frequency and quality score distribution over time. | Developer 2, Developer 1 |
| `OPT-03` | **Configurable Threshold Controls** | Adjust confidence threshold or PASS/FAIL cutoff score from UI settings. | Developer 1, Developer 2 |
| `OPT-04` | **Side-by-Side Original vs. Annotated Toggle** | Interactive toggle or slider to compare raw and defect-highlighted images. | Developer 2 |
