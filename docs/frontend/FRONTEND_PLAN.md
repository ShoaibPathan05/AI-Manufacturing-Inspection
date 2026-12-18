# Frontend Implementation Plan

- **Owner**: Developer 2 — Frontend Developer *(corrected from legacy Developer 3 numbering)*
- **Progress Status**: `NOT STARTED` (Planning Phase)

---

## 1. Objectives

1. Build a responsive, intuitive industrial quality inspection web interface inside `frontend/`.
2. Support both **file upload** and **live camera capture** for product images.
3. Visualize AI detection results clearly: defect bounding boxes, defect classifications, **Quality Score (0–100)**, and **PASS / FAIL** status.
4. Provide **Inspection History** browsing and an **Inspection Report Viewer** with print/download support.

---

## 2. Tasks

| Task ID | Description | Priority | Status |
| :--- | :--- | :--- | :--- |
| `FRNT-01` | Initialize frontend framework (`React + Vite + Tailwind CSS` proposed) and navigation shell | P0 | `TODO` |
| `FRNT-02` | Build Home / Dashboard page with KPI summary cards & recent inspections | P0 | `TODO` |
| `FRNT-03` | Build Image Upload page (drag-and-drop, preview, product metadata form) | P0 | `TODO` |
| `FRNT-04` | Build Camera Capture page (`getUserMedia`, snapshot preview, permission fallback) | P0 | `TODO` |
| `FRNT-05` | Build Inspection Processing loading state & error handling banners | P0 | `TODO` |
| `FRNT-06` | Build Inspection Results page with responsive bounding-box overlay, score gauge, PASS/FAIL badge, and defect table | P0 | `TODO` |
| `FRNT-07` | Build Inspection History page with search and PASS/FAIL/defect filtering | P0 | `TODO` |
| `FRNT-08` | Build Inspection Report viewer & print/download action | P0 | `TODO` |
| `FRNT-09` | Integrate API client with live Backend endpoints & verify responsiveness/tests | P0/P1 | `TODO` |

---

## 3. Dependencies

- Confirmation of frontend stack in [../04_TECH_STACK.md](../04_TECH_STACK.md).
- Frozen API contract in [../09_API_DOCUMENTATION.md](../09_API_DOCUMENTATION.md) so UI can build with realistic mock JSON before Backend finishes.
- Backend media URLs and CORS configuration from Developer 1 (Shoaib Pathan — Backend).

---

## 4. Acceptance Criteria

- [ ] All 7 planned views in `12_UI_UX_PLAN.md` are navigable and responsive across desktop and tablet screens.
- [ ] Bounding boxes scale accurately relative to rendered image size (`naturalWidth` / `naturalHeight` vs. displayed container).
- [ ] Camera capture converts captured canvas frame cleanly into a `Blob`/`File` accepted by `POST /api/inspect`.
- [ ] Quality score (`0–100`), `PASS`/`FAIL` status, and defect list update dynamically from API responses.
- [ ] Frontend checks in `docs/13_TESTING.md` (Section 3) pass.
