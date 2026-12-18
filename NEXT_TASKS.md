# NEXT_TASKS.md — Prioritized Task Queue

> **Priority Legend**:  
> - **P0**: Critical MVP tasks (must work for hackathon demo)  
> - **P1**: Important tasks (significantly strengthen quality, UX, and reliability)  
> - **P2**: Optional improvements (stretch goals if time permits)

---

## P0 — Critical MVP Tasks

| Task ID | Task | Owner | Status | Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| `T-001` | Confirm tech stack across AI/ML, Backend, Database, and Frontend in `docs/04_TECH_STACK.md` | All 3 Developers | `PENDING` | None |
| `T-002` | Research and select primary manufacturing defect dataset(s) and confirm supported defect classes | Developer 1 | `PENDING` | `T-001` |
| `T-003` | Freeze API contract (`POST /api/inspect`, `GET /api/inspections`, `GET /api/reports/{id}`) and AI output JSON schema | Developer 2 & Developer 1 & Developer 3 | `PENDING` | `T-001` |
| `T-004` | Initialize Python environment and AI/ML inference prototype (pretrained/baseline model + bounding box localization) | Developer 1 | `PENDING` | `T-001`, `T-002` |
| `T-005` | Initialize backend service, database tables (`Products`, `Inspections`, `DefectResults`, `InspectionReports`), and image upload handling | Developer 2 | `PENDING` | `T-001`, `T-003` |
| `T-006` | Implement quality score calculation (0–100) and PASS/FAIL decision engine | Developer 2 | `PENDING` | `T-003`, `T-005` |
| `T-007` | Initialize frontend app with Dashboard, Image Upload, and Inspection Results (annotated image + score + PASS/FAIL) | Developer 3 | `PENDING` | `T-001`, `T-003` |
| `T-008` | Integrate camera capture in browser (`getUserMedia` / file fallback) to capture product images | Developer 3 | `PENDING` | `T-007` |
| `T-009` | Connect Backend API to AI/ML inference module end-to-end | Developer 2 & Developer 1 | `PENDING` | `T-004`, `T-005` |
| `T-010` | Connect Frontend UI to live Backend inspection endpoints | Developer 3 & Developer 2 | `PENDING` | `T-007`, `T-009` |
| `T-011` | Implement automated inspection report generation (backend) and report viewer (frontend) | Developer 2 & Developer 3 | `PENDING` | `T-005`, `T-006`, `T-010` |

---

## P1 — Important Tasks

| Task ID | Task | Owner | Status | Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| `T-101` | Implement Inspection History page with search/filter by PASS/FAIL and defect type | Developer 3 & Developer 2 | `PENDING` | `T-005`, `T-010` |
| `T-102` | Fine-tune or calibrate confidence thresholds and scoring weights against validation samples | Developer 1 & Developer 2 | `PENDING` | `T-004`, `T-006` |
| `T-103` | Add clear loading/processing states and error handling (invalid file, camera denied, inference timeout) | Developer 3 & Developer 2 | `PENDING` | `T-010` |
| `T-104` | Add downloadable PDF/HTML/JSON export for inspection reports | Developer 2 & Developer 3 | `PENDING` | `T-011` |
| `T-105` | Write and execute unit & integration tests across AI, Backend, and Frontend (`docs/13_TESTING.md`) | All 3 Developers | `PENDING` | `T-009`, `T-010` |
| `T-106` | Rehearse full end-to-end demo script (`docs/17_FINAL_DEMO.md`) with verified test images | All 3 Developers | `PENDING` | `T-011`, `T-105` |

---

## P2 — Optional Improvements

| Task ID | Task | Owner | Status | Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| `T-201` | Batch image upload / multi-product queue inspection | Developer 2 & Developer 3 | `PENDING` | `T-010` |
| `T-202` | Dashboard analytics charts (defect distribution by category, pass/fail trend) | Developer 3 & Developer 2 | `PENDING` | `T-101` |
| `T-203` | Configurable PASS/FAIL quality threshold settings UI | Developer 2 & Developer 3 | `PENDING` | `T-006` |
| `T-204` | Model inference latency optimization (ONNX export / GPU check / image resizing tuning) | Developer 1 | `PENDING` | `T-004` |
