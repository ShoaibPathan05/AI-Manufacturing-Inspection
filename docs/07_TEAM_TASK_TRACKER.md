# 07 — Team Task Tracker (2 Developers)

> **Ownership**: Shared across both developers (`Developer 1 — Shoaib Pathan` & `Developer 2 — Frontend Developer`)  
> **Team Constraint**: Strictly **2 developers** (**Developer 1 — Shoaib Pathan**: Backend, DB, Architecture/API, AI/ML integration coordination, final backend decisions; **Developer 2 — Frontend Developer**: Frontend architecture/UI, API integration, frontend compatibility). There is **no Developer 3** and **no separate AI/ML developer**. *(Note: Backend implementation Phases `BE-01`..`BE-25` are tracked authoritatively in `docs/backend/BACKEND_PROGRESS.md`; items below represent the overall team overview.)*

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
| `AIML-01` | Download/prepare 3 user-approved public datasets (`VisA`, `BTAD`, `Plastic Shampoo Bottle`) | Developer 1 (Shoaib — AI/ML coordination) | P0 | `IN_PROGRESS` | None | Prep & split scripts verified (`15/15`); `btad.zip` `180 MB` & `VisA` `152 MB` resume-ready locally; Mendeley bottle `.rar` Cloudflare-gated |
| `AIML-02` | Finalize supported defect classes & label mapping *(13+ classes & 6 product families locked in `taxonomy.py`)* | Developer 1 (Shoaib — AI/ML coordination) | P0 | `DONE` | `AIML-01` | Multi-product mapping & validator implemented (`ai-model/tests/`) |
| `AIML-03` | Implement image preprocessing, EXIF/RGB normalization & validation utility | Developer 1 (Shoaib — AI/ML coordination) | P0 | `DONE` | `TECH-01` | Verified in `preprocessing.py` & `yolo_validator.py` |
| `AIML-04` | Build `YOLO26s` + `WideResNet50-2` PatchCore training/eval pipelines & Colab T4 notebook *(real GPU training ready for Colab run)* | Developer 1 (Shoaib — AI/ML coordination) | P0 | `BLOCKED` | `AIML-01`, `AIML-02` | `yolo26s.pt` downloaded (`20.4 MB`); Colab T4 notebook (`YOLO26s_and_PatchCore_Colab_GPU.ipynb`) & `backbone_onnx.py` tested (`15/15`); real training awaits Colab GPU run + full dataset archives |
| `AIML-05` | Build standardized backend multi-product inference adapters & evidence renderers | Developer 1 (Shoaib — AI/ML coordination) | P0 | `DONE` | `AIML-03`, `API-01` | Connected via `registry_bridge.py` (`TESTED_WITH_MOCKS` & NPZ fixture) |
| `AIML-06` | Evaluate trained models on held-out real industrial test images | Developer 1 (Shoaib — AI/ML coordination) | P1 | `BLOCKED` | `AIML-04` | Awaits trained artifacts; see `ai-model/docs/MODEL_EVALUATION_REPORT.md` |
| `BACK-01` | Initialize backend framework, config, and health endpoint (`BE-03`, `BE-07`) | Developer 1 (Shoaib — Backend) | P0 | `DONE` | `TECH-01` | Verified inside `backend/` |
| `BACK-02` | Design & implement database models and migrations (`BE-04`, `BE-05`, `BE-06`) | Developer 1 (Shoaib — Backend) | P0 | `DONE` | `TECH-01` | PostgreSQL 16.16 + 16 UUID models (`0003` head) verified |
| `BACK-03` | Implement secure upload & 4-bucket Supabase/Local storage handler (`BE-10`) | Developer 1 (Shoaib — Backend) | P0 | `DONE` | `BACK-01` | Local 4-bucket + DB metadata verified (`62/62`); Supabase 4-bucket `TESTED_WITH_MOCKS`, live `BLOCKED` |
| `BACK-04` | Implement Quality Score (0–100), product overrides & PASS/FAIL/MANUAL_REVIEW engine (`BE-16`) | Developer 1 (Shoaib — Backend) | P0 | `DONE` | `API-01` | Rule engine + `/settings/quality-rules` + product overrides verified |
| `BACK-05` | Build REST endpoints (`products`, `batches`, `inspections`, `review`, `feedback-dataset`, `product-families`, `demo/samples`, `analytics`, `dashboard`, `root-cause`, `prediction`) | Developer 1 (Shoaib — Backend) | P0 | `DONE` | `BACK-02`, `BACK-03`, `API-01` | All 21 OpenAPI paths (`91` schemas) live & tested; Dev 2 sign-off `PENDING_APPROVAL` |
| `BACK-06` | Connect live trained `ai-model/` weights into backend adapters (`BE-12`–`BE-14`) | Developer 1 (Shoaib — Backend) | P0 | `BLOCKED` | `AIML-04`, `BACK-05` | Orchestrator, registry bridge, ONNX & PatchCore NPZ tested; real industrial weights missing |
| `BACK-07` | Build automated PDF inspection report generator (`BE-21` ReportLab) | Developer 1 (Shoaib — Backend) | P0 | `DONE` | `BACK-05` | Inspection & summary `%PDF-` reports + signed download URL verified |
| `BACK-08` | Write backend unit, ML adapter, approved-manifest orchestration, 12-step demo, security & PostgreSQL E2E tests | Developer 1 (Shoaib — Backend) | P1 | `DONE` | `BACK-05` | `backend/tests/`: **`65 passed, 0 failed, 0 skipped`**; `ai-model/tests/`: **`15 passed`** |
| `FRNT-01` | Initialize frontend app, routing, and layout shell | Developer 2 (Frontend) | P0 | `TODO` | `TECH-01` | Setup inside `frontend/` |
| `FRNT-02` | Build Home / Dashboard page with summary stats & quick actions | Developer 2 (Frontend) | P0 | `TODO` | `FRNT-01` | Keep clean industrial UI |
| `FRNT-03` | Build Image Upload page (drag-and-drop + preview) | Developer 2 (Frontend) | P0 | `TODO` | `FRNT-01`, `API-01` | Validate image file size/type in UI |
| `FRNT-04` | Build Camera Capture interface (`getUserMedia` + snapshot) | Developer 2 (Frontend) | P0 | `TODO` | `FRNT-01` | Include camera permission error handling |
| `FRNT-05` | Build Inspection Processing & Results view with defect overlay | Developer 2 (Frontend) | P0 | `TODO` | `FRNT-03`, `API-01` | Render bounding boxes, score (0–100), PASS/FAIL |
| `FRNT-06` | Build Inspection History list & Report Viewer pages | Developer 2 (Frontend) | P0 | `TODO` | `FRNT-01`, `API-01` | Connect to history & report APIs |
| `FRNT-07` | Connect all frontend views to live Backend APIs | Developer 2 (Frontend) | P0 | `TODO` | `BACK-06`, `FRNT-05`, `FRNT-06` | Replace mock JSON with real HTTP calls |
| `FRNT-08` | Responsive polish, error states, and frontend UI tests | Developer 2 (Frontend) | P1 | `TODO` | `FRNT-07` | Store tests in `tests/frontend-tests/` |
| `SYNC-01` | Confirm tech stack in `04_TECH_STACK.md` | Dev 1 (Shoaib) & Dev 2 (Frontend) | P0 | `TODO` | None | Team sync |
| `API-01` | Review & approve `docs/shared/API_CONTRACT.md` (`v1.1-PROPOSED (Rev 2)`) & `TEAM_APPROVAL_TRACKER.md` | Dev 1 (Shoaib) & Dev 2 (Frontend) | P0 | `IN_PROGRESS` | `SYNC-01` | `PENDING_APPROVAL`; unblocks `BE-08`/`BE-09` & Frontend |
| `DEMO-01` | Run E2E verification (`13_TESTING.md`) & rehearse demo (`17_FINAL_DEMO.md`) | Dev 1 (Shoaib) & Dev 2 (Frontend) | P1 | `TODO` | `BACK-07`, `FRNT-07` | Final sprint |
