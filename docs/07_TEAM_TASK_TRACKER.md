# 07 — Team Task Tracker (3 Developers)

> **Ownership**: Shared across all 3 developers  
> **Team Constraint**: Exactly **3 developers** (Developer 1: AI/ML & CV, Developer 2: Backend & DB, Developer 3: Frontend). All tasks are assigned exclusively within these three engineering roles.

---

## Status Legend
- `TODO`: Not started
- `IN_PROGRESS`: Actively being built
- `BLOCKED`: Waiting on dependency or decision
- `DONE`: Implemented and verified

---

## Task Allocation Table

| Task ID | Task Description | Developer Owner | Priority | Status | Dependencies | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `AIML-01` | Research and select public manufacturing defect dataset(s) | Developer 1 (AI/ML) | P0 | `TODO` | None | Document options & licenses in `docs/ai-ml/DATASET_RESEARCH.md` |
| `AIML-02` | Finalize supported defect classes & label mapping | Developer 1 (AI/ML) | P0 | `TODO` | `AIML-01` | Sync labels with `11_DEFECT_CLASSIFICATION.md` |
| `AIML-03` | Implement image preprocessing & validation utility | Developer 1 (AI/ML) | P0 | `TODO` | `TECH-01` | Handle RGB conversion, EXIF, resize |
| `AIML-04` | Select/train/fine-tune defect detection & localization model | Developer 1 (AI/ML) | P0 | `TODO` | `AIML-01`, `AIML-02` | Pretrained/transfer learning recommended for 24h |
| `AIML-05` | Build standardized `predict(image_path)` inference wrapper | Developer 1 (AI/ML) | P0 | `TODO` | `AIML-03`, `AIML-04`, `API-01` | Must return bbox, class, confidence, inference time |
| `AIML-06` | Evaluate model on clean & defective test images | Developer 1 (AI/ML) | P1 | `TODO` | `AIML-05` | Log verified results only in `MODEL_PROGRESS.md` |
| `BACK-01` | Initialize backend framework, config, and health endpoint | Developer 2 (Backend) | P0 | `TODO` | `TECH-01` | Setup inside `backend/` |
| `BACK-02` | Design & implement database models and migrations | Developer 2 (Backend) | P0 | `TODO` | `TECH-01` | Entities in `08_DATABASE_DESIGN.md` |
| `BACK-03` | Implement secure image upload & storage handler | Developer 2 (Backend) | P0 | `TODO` | `BACK-01` | Validate MIME, extension, file size |
| `BACK-04` | Implement Quality Score (0–100) & PASS/FAIL decision service | Developer 2 (Backend) | P0 | `TODO` | `API-01` | Document weights & threshold rule clearly |
| `BACK-05` | Build REST endpoints (`POST /api/inspect`, history, detail) | Developer 2 (Backend) | P0 | `TODO` | `BACK-02`, `BACK-03`, `BACK-04` | Use mock AI service until `AIML-05` is ready |
| `BACK-06` | Integrate live `ai-model/` inference module into backend | Developer 2 (Backend) | P0 | `TODO` | `AIML-05`, `BACK-05` | Coordinate with Developer 1 |
| `BACK-07` | Build automated inspection report generator (JSON/HTML/PDF) | Developer 2 (Backend) | P0 | `TODO` | `BACK-05` | Save output or serve dynamically from `reports/` |
| `BACK-08` | Write backend unit & API integration tests | Developer 2 (Backend) | P1 | `TODO` | `BACK-05` | Store in `tests/backend-tests/` |
| `FRNT-01` | Initialize frontend app, routing, and layout shell | Developer 3 (Frontend) | P0 | `TODO` | `TECH-01` | Setup inside `frontend/` |
| `FRNT-02` | Build Home / Dashboard page with summary stats & quick actions | Developer 3 (Frontend) | P0 | `TODO` | `FRNT-01` | Keep clean industrial UI |
| `FRNT-03` | Build Image Upload page (drag-and-drop + preview) | Developer 3 (Frontend) | P0 | `TODO` | `FRNT-01`, `API-01` | Validate image file size/type in UI |
| `FRNT-04` | Build Camera Capture interface (`getUserMedia` + snapshot) | Developer 3 (Frontend) | P0 | `TODO` | `FRNT-01` | Include camera permission error handling |
| `FRNT-05` | Build Inspection Processing & Results view with defect overlay | Developer 3 (Frontend) | P0 | `TODO` | `FRNT-03`, `API-01` | Render bounding boxes, score (0–100), PASS/FAIL |
| `FRNT-06` | Build Inspection History list & Report Viewer pages | Developer 3 (Frontend) | P0 | `TODO` | `FRNT-01`, `API-01` | Connect to history & report APIs |
| `FRNT-07` | Connect all frontend views to live Backend APIs | Developer 3 (Frontend) | P0 | `TODO` | `BACK-06`, `FRNT-05`, `FRNT-06` | Replace mock JSON with real HTTP calls |
| `FRNT-08` | Responsive polish, error states, and frontend UI tests | Developer 3 (Frontend) | P1 | `TODO` | `FRNT-07` | Store tests in `tests/frontend-tests/` |
| `SYNC-01` | Confirm tech stack in `04_TECH_STACK.md` | All 3 Developers | P0 | `TODO` | None | First 60-minute team sync |
| `API-01` | Freeze API & AI output JSON contracts in `09_API_DOCUMENTATION.md` | All 3 Developers | P0 | `TODO` | `SYNC-01` | Unblocks parallel backend/frontend/AI work |
| `DEMO-01` | Run E2E verification (`13_TESTING.md`) & rehearse demo (`17_FINAL_DEMO.md`) | All 3 Developers | P1 | `TODO` | `BACK-07`, `FRNT-07` | Final 2-hour sprint |
