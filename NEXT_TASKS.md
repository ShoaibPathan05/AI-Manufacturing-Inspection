# NEXT_TASKS.md — Prioritized Task Queue

> **Priority Legend**:  
> - **P0**: Critical MVP tasks (must work for hackathon demo)  
> - **P1**: Important tasks (significantly strengthen quality, UX, and reliability)  
> - **P2**: Optional improvements (stretch goals if time permits)
>
> **Team Structure (Updated 2026-12-18)**: **Developer 1 — Shoaib Pathan** (Backend, Architecture/API, DB/Migrations, AI/ML Integration Coordination, Final Backend Decisions) and **Developer 2 — Frontend Developer** (Frontend UI, API Integration & Contract Compatibility). There is **no Developer 3** and **no separate AI/ML developer**.  
> **Backend Note**: For the authoritative 25-phase backend roadmap and granular checklist aligned with `Updated_Backend_Developer_Specification.pdf` & `Updated_Frontend_Developer_Specification.pdf`, see [docs/shared/API_CONTRACT.md](docs/shared/API_CONTRACT.md), [docs/backend/BACKEND_PLAN.md](docs/backend/BACKEND_PLAN.md), and [docs/backend/BACKEND_TASKS.md](docs/backend/BACKEND_TASKS.md).

---

## P0 — Critical MVP Tasks

| Task ID | Task | Owner | Status | Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| `T-001` | Confirm tech stack across Backend, Database, AI/ML integration, and Frontend in `docs/04_TECH_STACK.md` | Dev 1 (Shoaib) & Dev 2 (Frontend) | `PENDING` | None |
| `T-002` | Complete downloads & prep for the 3 approved datasets (`VisA` `152 MB / 1.79 GB`, `BTAD` `180 MB / 1.14 GB` resumable; `Plastic Shampoo Bottle` browser download `SHA-256: 530f60...` due to Cloudflare gate) | Developer 1 (Shoaib — AI/ML coordination) | `IN_PROGRESS` | `T-001` |
| `T-003` | Review & approve `API_CONTRACT.md` (`OQ-01`..`OQ-08`, `REF-01` `images`, `STG-01`) — Backend baseline implemented (`v1.1-IMPL`), awaiting Dev 2 (Frontend) compatibility sign-off in `TEAM_APPROVAL_DEV2.md` | Developer 1 (Shoaib) & Developer 2 (Frontend) | `IN_PROGRESS` | `T-001` |
| `T-004` | Execute Colab Free T4 GPU notebook (`YOLO26s_and_PatchCore_Colab_GPU.ipynb`) -> drop trained `YOLO26s` `.onnx`/`.pt` + `WideResNet50-2` PatchCore bundle into `ai-model/` *(pipeline code, `yolo26s.pt` checkpoint & 15/15 tests ready)* | Developer 1 (Shoaib — AI/ML coordination) | `BLOCKED` | `T-001`, `T-002` |
| `T-005` | Backend `BE-04` & `BE-06` Live DB Verification (`BLK-005`): PostgreSQL 16.16 active, `0001`–`0003 (head)` applied, `65/65` backend pytest pass | Developer 1 (Shoaib) | `DONE` | None |
| `T-006` | Backend `BE-08`–`BE-10`: Products CRUD + `REF-01` `images` + rollback, Batches `GET/POST`, 4-bucket Supabase routing + DB `0003` metadata & local signed `STG-01` | Developer 1 (Shoaib) | `DONE` *(local + Supabase mocks)* | Dev 2 sign-off / Live Supabase creds |
| `T-006B` | Backend & `ai-model` `BE-11`–`BE-23`, `BE-25`: Async `202` inspections, `YOLO26s` + `WideResNet50-2` adapters, multi-product registry bridge (`6` families), product quality overrides, `feedback-dataset`, `product-families`, `demo/samples`, 12-step demo (`run_public_demo_e2e.py`), reports, OpenAPI (`21` paths) | Developer 1 (Shoaib) | `DONE` *(pipeline & mocks)* | Real `ai-model/` Colab bundle (`T-004`) |
| `T-007` | Initialize frontend app with Dashboard, Image Upload, and Inspection Results (annotated image + score + PASS/FAIL) | Developer 2 (Frontend) | `PENDING` | `T-001`, `T-003` |
| `T-008` | Integrate camera capture in browser (`getUserMedia` / file fallback) to capture product images | Developer 2 (Frontend) | `PENDING` | `T-007` |
| `T-009` | Connect Backend AI adapters to real `ai-model/` weights/runtime and verify YOLO & PatchCore predictions *(test doubles & `unavailable` state already verified)* | Developer 1 (Shoaib) | `PENDING` | `T-004` |
| `T-010` | Connect Frontend UI to live Backend endpoints (`backend/openapi.json` & `docs/backend/API_INTEGRATION.md` ready) | Developer 2 (Frontend) & Developer 1 (Shoaib) | `PENDING` | `T-007` |
| `T-011` | Implement Frontend report viewer connected to working backend `POST/GET /api/v1/reports` PDF generation | Developer 2 (Frontend) | `PENDING` | `T-010` |

---

## P1 — Important Tasks

| Task ID | Task | Owner | Status | Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| `T-101` | Implement Inspection History page with search/filter by PASS/FAIL and defect type | Developer 2 (Frontend) & Developer 1 (Shoaib) | `PENDING` | `T-005`, `T-010` |
| `T-102` | Technically verify and calibrate confidence thresholds and scoring weights against validation samples | Developer 1 (Shoaib) & Developer 2 (Frontend review) | `PENDING` | `T-004`, `T-006` |
| `T-103` | Add clear loading/processing states and error handling (invalid file, camera denied, inference timeout) | Developer 2 (Frontend) & Developer 1 (Shoaib) | `PENDING` | `T-010` |
| `T-104` | Add downloadable PDF/HTML/JSON export for inspection reports | Developer 1 (Shoaib) & Developer 2 (Frontend) | `PENDING` | `T-011` |
| `T-105` | Write and execute unit & integration tests across Backend, AI integration, and Frontend (`docs/13_TESTING.md`) | Dev 1 (Shoaib) & Dev 2 (Frontend) | `PENDING` | `T-009`, `T-010` |
| `T-106` | Rehearse full end-to-end demo script (`docs/17_FINAL_DEMO.md`) with verified test images | Dev 1 (Shoaib) & Dev 2 (Frontend) | `PENDING` | `T-011`, `T-105` |

---

## P2 — Optional Improvements

| Task ID | Task | Owner | Status | Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| `T-201` | Batch image upload / multi-product queue inspection | Developer 1 (Shoaib) & Developer 2 (Frontend) | `PENDING` | `T-010` |
| `T-202` | Dashboard analytics charts (defect distribution by category, pass/fail trend) | Developer 2 (Frontend) & Developer 1 (Shoaib) | `PENDING` | `T-101` |
| `T-203` | Configurable PASS/FAIL quality threshold settings UI | Developer 1 (Shoaib) & Developer 2 (Frontend) | `PENDING` | `T-006` |
| `T-204` | Model inference latency optimization (ONNX export / GPU check / image resizing tuning) | Developer 1 (Shoaib — AI/ML coordination) | `PENDING` | `T-004` |
