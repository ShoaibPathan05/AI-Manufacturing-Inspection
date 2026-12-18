# Backend Implementation Plan

- **Owner**: Developer 2 — Backend Developer 2 (Backend & Database)
- **Progress Status**: `NOT STARTED` (Planning Phase)

---

## 1. Objectives

1. Design and implement the REST API server inside `backend/`.
2. Implement database persistence (`Products`, `Inspections`, `DefectResults`, `InspectionReports`).
3. Handle secure product image uploads (from file upload or camera capture) and serve original/annotated images cleanly.
4. Integrate Developer 1's AI/ML defect detection module behind a clean service interface.
5. Implement deterministic **Quality Score (0–100)** calculation, **PASS/FAIL** verdict logic, inspection history queries, and **automated inspection report generation**.

---

## 2. Tasks

| Task ID | Description | Priority | Status |
| :--- | :--- | :--- | :--- |
| `BACK-01` | Initialize backend project (`FastAPI` proposed), environment config, and `/api/health` | P0 | `TODO` |
| `BACK-02` | Implement DB models & initialization (`08_DATABASE_DESIGN.md`) | P0 | `TODO` |
| `BACK-03` | Build safe file upload & image validation/storage service | P0 | `TODO` |
| `BACK-04` | Build mock AI service adapter first, then swap in live `ai-model/` wrapper | P0 | `TODO` |
| `BACK-05` | Implement Quality Score (0–100) & PASS/FAIL decision engine | P0 | `TODO` |
| `BACK-06` | Implement `POST /api/inspect`, `GET /api/inspections`, `GET /api/inspections/{id}`, `GET /api/dashboard/summary` | P0 | `TODO` |
| `BACK-07` | Implement automated inspection report builder & `/api/reports/{inspection_id}` (+ download) | P0 | `TODO` |
| `BACK-08` | Write unit & API tests in `tests/backend-tests/` | P1 | `TODO` |

---

## 3. Dependencies

- Confirmation of backend framework & database in [../04_TECH_STACK.md](../04_TECH_STACK.md).
- Finalized API JSON contract in [../09_API_DOCUMENTATION.md](../09_API_DOCUMENTATION.md) and [API_INTEGRATION.md](API_INTEGRATION.md).
- Developer 1's inference wrapper signature and defect class taxonomy.

---

## 4. Acceptance Criteria

- [ ] All `P0` endpoints documented in `09_API_DOCUMENTATION.md` respond with valid status codes and schemas.
- [ ] Uploaded images are validated (type + size) and stored safely without path traversal vulnerabilities.
- [ ] Quality Score stays strictly within `0–100` and PASS/FAIL matches documented rules.
- [ ] Every inspection persists across server restarts and generates an inspection report record.
- [ ] Backend test suite passes cleanly (`docs/13_TESTING.md` Section 2).
