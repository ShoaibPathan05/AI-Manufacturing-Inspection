# 01 — Problem Statement (PS25)

> **Project**: AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System  
> **Problem Statement ID**: PS25  
> **Document Type**: Shared Reference

---

## 1. Manufacturing Context

In modern manufacturing industries (automotive components, metal fabrication, electronics housings, packaging, ceramics, and consumer goods), surface quality directly determines product reliability, safety, and customer satisfaction.

Manufactured products frequently develop surface anomalies during machining, molding, stamping, handling, or assembly, including:
- **Scratches** (abrasion lines or tool marks)
- **Cracks** (structural fractures or stress fissures)
- **Dents** (localized surface deformations)
- **Holes / Pinholes** (unintended punctures, voids, or pitting)
- **Other surface defects** (stains, corrosion spots, burrs, or edge chips, depending on product material)

---

## 2. Limitations of Traditional Manual Inspection

Traditional quality control relies heavily on human inspectors examining products visually under factory lighting. This approach suffers from several critical drawbacks:

1. **Slow Inspection Throughput**: Manual inspection creates bottlenecks on fast-moving production lines.
2. **Inconsistency & Subjectivity**: Different inspectors—or the same inspector across shifts—apply inconsistent pass/fail judgments.
3. **Human Fatigue & Micro-Defect Misses**: Repetitive inspection causes visual fatigue, increasing the risk of missing small scratches, hairline cracks, or subtle dents.
4. **Poor Traceability**: Paper logs or manual spreadsheets make it difficult to audit defect locations, calculate consistent quality scores, or analyze recurring defect trends.
5. **High Rework & Wastage Costs**: Late discovery of defects leads to defective batches reaching customers or unnecessary scrapping of salvageable parts.

---

## 3. Proposed AI-Based Solution

We propose an **AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System** delivered as an interactive web application that acts as a smart quality inspector.

### Core Capabilities
1. **Image Acquisition**: Upload existing product images or capture live images directly through a camera/webcam.
2. **AI Computer Vision Analysis**: Run automated defect detection on the uploaded/captured image.
3. **Defect Localization**: Highlight exact defect locations on the product image (bounding boxes / visual overlays).
4. **Defect Classification**: Categorize detected defects (scratches, cracks, dents, holes, and other surface defects—bounded by final dataset/model capability).
5. **Quantitative Quality Scoring**: Compute an objective product quality score between **0 and 100**.
6. **Automated Verdict**: Assign a deterministic **PASS** or **FAIL** decision based on score thresholds and defect severity rules.
7. **Automated Inspection Reports**: Persist inspection history and generate structured inspection reports for quality assurance audits.

---

## 4. Alignment with PS25 Objectives

- **Improve Product Quality**: Catch surface flaws early with consistent AI evaluation.
- **Reduce Manufacturing Wastage**: Identify defect types and patterns before downstream processing.
- **Minimize Manual Inspection Effort**: Automate repetitive visual screening so operators focus on edge cases and corrective actions.
- **Support Intelligent Industrial Automation**: Provide API-driven inspection, structured scoring, and digital reporting ready for modern factory workflows.
