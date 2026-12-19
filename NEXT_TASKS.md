# NEXT_TASKS.md — Prioritized Task Queue

> **Last Updated**: 2026-12-19  
> **Current State**: Local backend, PostgreSQL schema, approved CPU inference runtime, datasets, and documentation are verified locally. Live frontend/browser E2E and live Supabase are unverified. No product family is `READY`.  
> **Team**: **Developer 1 — Shoaib Pathan** (Backend, Database, AI/ML Integration Coordination, Final Backend Decisions) and **Developer 2 — Frontend Developer** (Frontend UI, API Integration, Compatibility Sign-Off). No Developer 3.

---

## P0 — Must Verify Before Hackathon Demo

| Task ID | Task | Owner | Status | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `T-001` | Run frontend test suite, TypeScript/Vite build, and live browser E2E against `http://127.0.0.1:8000` | Developer 2 (Frontend) | `PENDING` | Frontend source exists under `frontend/`; this verification did not execute it. Record actual observed output only. |
| `T-002` | Confirm CORS origin for actual frontend dev server and verify signed media/report URLs in browser | Developer 2 (Frontend) | `PENDING` | Local backend CORS defaults include `http://localhost:5173` and `http://127.0.0.1:5173`. |
| `T-003` | Review and sign `docs/shared/TEAM_APPROVAL_DEV2.md` after browser verification | Developer 2 (Frontend) | `PENDING_APPROVAL` | Do not claim sign-off before actual completion. |
| `T-004` | Rehearse final local demo and keep demo labels honest (`LIMITED`, `PROXY_ONLY`, `INSUFFICIENT_REFERENCE_DATA`) | Dev 1 + Dev 2 | `IN_PROGRESS` | Backend 12-step demo passes; synthetic fixture/test doubles are labeled `is_real_dataset=false`. |
| `T-005` | Review current limitations with presenter: no defect YOLO, no `READY` family, shampoo dataset blocked, live Supabase deferred | Dev 1 (Shoaib) | `DONE` | [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md), [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md) |

---

## P1 — Important Follow-Up Work

| Task ID | Task | Owner | Status | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `T-101` | Add a governed workflow that promotes a product reference profile to `READY` only after approved calibration/evaluation evidence | Developer 1 (Shoaib) | `PENDING` | No public API currently marks a product profile or family `READY`. |
| `T-102` | Obtain a defect-specific YOLO checkpoint through an approved training/data process | Developer 1 (Shoaib) | `BLOCKED` | No defect-specific `best.pt`/`.onnx` exists. Custom YOLO fine-tuning was not performed; COCO classes must not be relabeled as defects. |
| `T-103` | Manually download Plastic Shampoo Bottle archive in browser, verify expected SHA-256, and prepare splits | Developer 1 / User | `BLOCKED` | Mendeley/Cloudflare gate; expected SHA-256 `530f60bbc145c839b143542ec3793024792393067c87879d52e8f9c769f18506`. |
| `T-104` | Configure verified camera calibration (`calibrated=true`, `mm_per_px`) for products needing physical area | Developer 1 / Product Owner | `PENDING` | `affected_area_mm2` must remain `null` without calibration. |
| `T-105` | Optionally activate and verify live Supabase Storage/auth in a staging environment | Developer 1 (Shoaib) | `DEFERRED` | Local storage is active; [`docs/FUTURE_SUPABASE_MIGRATION.md`](docs/FUTURE_SUPABASE_MIGRATION.md) is the migration plan. |
| `T-106` | Re-run backend and `ai-model` suites after any source change | Owner of changed module | `PENDING` | Baseline verified: backend `76 passed, 1 warning in 123.56s`; `ai-model` `15 passed in 48.46s`. |

---

## P2 — Optional Post-Hackathon Improvements

| Task ID | Task | Owner | Status | Dependencies / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `T-201` | Improve PatchCore bank recall/FPR with bounded CPU memory and approved data | Developer 1 (Shoaib) | `PENDING` | Several approved banks have weak test recall or high FPR; metrics are in [`docs/ML_MODEL_DOCUMENTATION.md`](docs/ML_MODEL_DOCUMENTATION.md). |
| `T-202` | Add WebSocket live progress updates while preserving polling API schemas | Developer 1 (Shoaib) | `PENDING` | Contract update required first. |
| `T-203` | Add IP camera / RTSP ingestion and line/machine/camera management APIs | Developer 1 (Shoaib) | `PENDING` | Out of current verified scope; documented as deferred. |
| `T-204` | Add automated retraining/curation pipeline from reviewed feedback | Developer 1 (Shoaib) | `PENDING` | Human reviews queue `feedback_dataset_items` only; no auto-retraining exists. |

---

## Completed Verified Milestones

- [x] Local FastAPI backend and PostgreSQL `16.16` test/dev schema through Alembic `0006_video_inspection_tables` (`31` application tables + `alembic_version`).
- [x] Auth modes (`demo`/`jwt`), RBAC, products, reference uploads, batches, async inspections, quality rules, human review, root cause, prediction, analytics, ReportLab reports, video inspection, admin/config/audit, model/dataset registries, and local signed storage.
- [x] Real CPU ONNX runtime verification: `yolo26s.pt`/`yolo26s.onnx` (COCO-80, not defect model), `WideResNet50-2` layer2+3 extractor, and 8 approved PatchCore memory banks.
- [x] VisA/BTAD raw archives, prepared PatchCore/YOLO splits, dataset validation, merged inventory, and provenance registry.
- [x] Backend `76 passed`; `ai-model` `15 passed`; OpenAPI `53` paths / `167` schemas; 12-step synthetic-fixture demo exit `0`.
- [x] Required documentation set present under `docs/` and root trackers updated.
