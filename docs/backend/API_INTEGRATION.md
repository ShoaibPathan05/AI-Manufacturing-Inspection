# API Integration Specification

- **Owner**: Developer 2 — Backend Developer 2 (Coordinated with Developer 1 & Developer 3)
- **Progress Status**: `PROPOSED` (Contract Draft — Pending 3-Developer Freeze)

---

## 1. Objectives

Define exact communication rules between:
1. **Frontend (`frontend/`, Developer 3)** ↔ **Backend (`backend/`, Developer 2)**
2. **Backend (`backend/`, Developer 2)** ↔ **AI/ML Module (`ai-model/`, Developer 1)**

---

## 2. Integration Flow & Tasks

| Task | Description | Owners | Status |
| :--- | :--- | :--- | :--- |
| `INT-01` | Agree on `POST /api/inspect` `multipart/form-data` fields and JSON response | Dev 2 + Dev 3 | `TODO` |
| `INT-02` | Agree on Python inference call signature (`predict_defects(image_path, conf_threshold)`) | Dev 2 + Dev 1 | `TODO` |
| `INT-03` | Agree on bounding-box coordinate format (absolute pixel `[x1, y1, x2, y2]` + `image_width`, `image_height`) | Dev 1 + Dev 2 + Dev 3 | `TODO` |
| `INT-04` | Verify CORS headers and media URL resolution (`http://localhost:8000/media/...`) | Dev 2 + Dev 3 | `TODO` |
| `INT-05` | Replace Backend mock AI adapter with live `ai-model/` inference | Dev 2 + Dev 1 | `TODO` |

---

## 3. Proposed Backend ↔ AI Module Contract

```python
# Proposed Python call signature in ai-model/
def predict_defects(image_path: str, conf_threshold: float = 0.25) -> dict:
    """
    Returns:
    {
        "image_width": int,
        "image_height": int,
        "inference_time_ms": float,
        "model_version": str,
        "annotated_image_path": str | None,
        "defects": [
            {
                "defect_type": str,   # e.g. "scratch" | "crack" | "dent" | "hole" | "other"
                "confidence": float,  # 0.0 - 1.0
                "bbox": { "x1": float, "y1": float, "x2": float, "y2": float },
                "area_ratio": float,  # 0.0 - 1.0
                "severity": str       # "low" | "medium" | "high"
            }
        ]
    }
    """
```

---

## 4. Quality Score & PASS/FAIL Contract (`PROPOSED`)

- **Base Score**: `100.0`
- **Defect Penalty Formula (`PROPOSED`)**:
  - Severity base penalties: `low = 8`, `medium = 18`, `high = 35` (calibrated by confidence and/or area ratio).
  - `quality_score = max(0.0, min(100.0, round(100.0 - sum(penalties), 1)))`
- **Verdict Rule (`PROPOSED`)**:
  - `FAIL` if `quality_score < PASS_SCORE_THRESHOLD` (default `75`) **OR** if at least one `high` severity critical defect (`crack` / `hole`) is detected above critical confidence.
  - Otherwise `PASS`.

---

## 5. Dependencies & Acceptance Criteria

- **Dependencies**: Tech stack confirmation (`04_TECH_STACK.md`) and model output stability (`ai-model/`).
- **Acceptance Criteria**:
  - [ ] Frontend uploads/captures an image → Backend invokes real AI module → Frontend renders exact bounding boxes aligned on the image, exact score, PASS/FAIL badge, and saved report.
