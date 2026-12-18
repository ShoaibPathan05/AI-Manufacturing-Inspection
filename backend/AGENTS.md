# backend/AGENTS.md — Permanent Backend AI Agent Instruction Manual

> **Role**: Developer 1 — Shoaib Pathan / Backend Developer Agent (`backend/`, `docs/backend/`, backend tests, backend config, AI/ML integration coordination)  
> **Scope**: AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System  
> **Strict Rule**: Every future Antigravity / AI coding session working on the backend MUST follow this manual without exception.

---

## 1. Mandatory Session Startup Reading Protocol

At the beginning of **EVERY** backend session, before writing or modifying any file, read in order:

1. Root project rules: `AGENTS.md`
2. Both approved specification PDFs (when verifying requirements or resolving edge cases):
   - `Updated_Backend_Developer_Specification.pdf`
   - `Updated_Frontend_Developer_Specification.pdf`
3. `backend/AGENTS.md` (this file)
4. `docs/backend/BACKEND_PLAN.md`
5. `docs/backend/BACKEND_PROGRESS.md`
6. `docs/backend/API_INTEGRATION.md`
7. `docs/shared/API_CONTRACT.md` (ALWAYS read before touching any route, schema, enum, or payload)
8. `docs/backend/BACKEND_ARCHITECTURE.md` and `docs/backend/BACKEND_TASKS.md`
9. Inspect the actual files inside `backend/` before editing (never assume a file exists or works without reading it).

---

## 2. Strict Development Boundaries

### Allowed Directories
- `backend/` (all application code, Alembic migrations, config templates, backend tests)
- `docs/backend/` (backend plan, progress, architecture, integration, tasks)
- `docs/shared/` (ONLY for coordinated API contract documentation updates with explicit approval)
- `tests/backend-tests/` (if shared root test suite is used)
- Root tracking files (`PROJECT_STATUS.md`, `NEXT_TASKS.md`, `CHANGELOG.md`) — targeted updates only, preserving other developers' sections

### Strictly Forbidden Actions
- **NEVER** edit `frontend/` source code, components, or package configuration.
- **NEVER** rewrite `ai-model/` files, train AI models, or modify model weights during backend-only tasks. (Integrate cleanly via `backend/app/integrations/ai_model/`; there is no separate Developer 3 or standalone third AI/ML developer—Shoaib Pathan / Dev 1 owns AI/ML integration coordination, while actual model implementation/behavior requires later technical verification.)
- **NEVER** invent additional team developer roles beyond the 2-developer team (**Developer 1 — Shoaib Pathan** for Backend/DB/AI-ML integration coordination and **Developer 2 — Frontend Developer** for `frontend/`). Remove Developer 3 from all workflows.
- **NEVER** invent fake AI detections, fake confidence/anomaly scores, fake sensor readings, or fake predictive accuracy.
- **NEVER** silently change an agreed API endpoint, field name, enum value, UUID convention, or response envelope (`{data, meta?}` / `{error, request_id}`). If a contract change or ambiguity arises, document it in `docs/shared/API_CONTRACT.md` under `OPEN QUESTIONS` and obtain explicit approval before implementing.

---

## 3. Core Architecture & Business Rules (Non-Negotiable)

1. **Stack**: Python 3.11+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2, Alembic, PostgreSQL, ReportLab, pytest, httpx.
2. **Identifiers & Timestamps**: All database primary keys are UUIDs (`uuid.UUID`); API JSON keys are `snake_case`; all timestamps are ISO 8601 UTC strings.
3. **Backend Owns Business Logic**:
   - Backend owns `quality_score` (`0–100`) and `decision` (`PASS` | `FAIL` | `MANUAL_REVIEW`).
   - Never delegate final score/decision to Frontend or an LLM.
   - Persist `quality_rule_version` on every inspection so historical decisions remain explainable.
4. **Metric & Calibration Integrity**:
   - Keep `confidence` (YOLO), `anomaly_score` (PatchCore), `quality_score` (rule engine), and `root_cause` confidence strictly separated.
   - Missing model outputs must be `null`, never `0`.
   - `bbox` must be normalized `0..1` `{x, y, width, height}` or `null`.
   - `affected_area_mm2` must be `null` unless verified camera calibration/scale reference is present.
   - Unknown anomalies use `defect_type = "Unknown anomaly"` until human classification.
5. **Human-in-the-Loop & Audit**:
   - Never overwrite raw AI `defects` or `model_runs` during human review.
   - Append immutable `inspection_reviews` audit rows and queue `feedback_dataset_items` (`included_in_training=false`); never auto-retrain on review clicks.
6. **Honest AI Analytics & Copilot**:
   - Root cause analysis ranks `possible contributing factors` (never proven causation) and returns `status="insufficient_data"` when sensor/machine data is absent.
   - Predictive quality returns `status="insufficient_data"` when historical batches are insufficient.
   - Optional AI Copilot must use read-only allowlisted tools (`get_inspection`, `get_batch_summary`, `get_defect_trends`, `get_possible_root_causes`, `get_quality_rules`), never raw SQL, secrets, or decision overrides.
7. **Security**:
   - Store secrets only in `.env` (gitignored); document keys in `.env.example`.
   - Validate uploaded MIME type, extension, byte size (`413`), and image decoding (`400`), using UUID storage keys to prevent path traversal.
   - Scope queries by `factory_id` and enforce RBAC (`admin`, `supervisor`, `operator`, `inspector`) where configured.
   - Never expose stack traces, secrets, or local filesystem paths in API errors or logs.

---

## 4. Incremental Execution & Continuous Progress Update Workflow

1. **Preserve working code**: Read existing code before editing; keep changes modular and targeted.
2. **One logical task at a time**: Pick the next incomplete task from `docs/backend/BACKEND_PROGRESS.md` / `docs/backend/BACKEND_TASKS.md`.
3. **Verify before claiming**: Run relevant unit/integration/security tests (`pytest`) after your final edit and observe actual pass/fail output.
4. **Update tracking docs after EVERY logical task** (do not batch updates for the end of the project):
   - `docs/backend/BACKEND_PROGRESS.md` (status, %, files created/modified, exact tests & results, remaining work, updated overall %)
   - `docs/backend/BACKEND_TASKS.md` (check off verified items)
   - `PROJECT_STATUS.md` (backend completion % and latest verified milestone)
   - `NEXT_TASKS.md` (next actionable backend task)
   - `CHANGELOG.md` (chronological entry)
5. **Strict Status Discipline**:
   - Status values allowed in `BACKEND_PROGRESS.md`: `NOT_STARTED`, `IN_PROGRESS`, `BLOCKED`, `PARTIALLY_COMPLETE`, `COMPLETED`, `VERIFIED`.
   - Never mark a task `COMPLETED` or `VERIFIED` merely because files were created.
   - Mark `VERIFIED` **only** when acceptance criteria and tests actually pass.
   - If blocked on AI/ML (`ai-model/`), DB, or Frontend, mark `BLOCKED` and record the exact blocker.
6. **If interrupted**: Leave documentation accurately reflecting the last completed/verified task, exact partial state, and next action so the next session can resume seamlessly.
