# Backend & Database Service (`backend/`)

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)  
> **Status**: **Backend MVP, Governance APIs & Local CPU ML Integration Implemented & Verified** (`76 passed, 1 warning in 123.56s` against PostgreSQL `16.16` `manufacturing_inspection_test`; Alembic head `0006_video_inspection_tables`; `31` application tables + `alembic_version`; `backend/openapi.json` exported with `53` paths / `167` schemas; `ai-model` `15 passed in 48.46s`; 8 approved PatchCore banks CPU-verified). External gaps remain honest: no defect-specific YOLO checkpoint, no family `READY`, live Supabase deferred, live browser/frontend E2E unverified, Dev 2 formal contract sign-off `PENDING_APPROVAL`.  
> **Primary Specifications**: `Updated_Backend_Developer_Specification.pdf`, `Updated_Frontend_Developer_Specification.pdf`, [../docs/shared/API_CONTRACT.md](../docs/shared/API_CONTRACT.md)

---

## 1. Backend Purpose

The `backend/` service is the **single source of truth** for the AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System. It manages:
- Factory/tenant scoping, product inspection profiles, normal reference images, and production batches.
- Secure image uploads, validation, and object storage references.
- Orchestration of AI/ML inference (`ai-model/`): YOLO known defect detection + Anomalib/PatchCore unknown anomaly detection.
- Rule-driven severity & damage measurement, deterministic Quality Score (`0–100`), and `PASS` / `FAIL` / `MANUAL_REVIEW` decisions.
- Human-in-the-loop review audit trails and dataset feedback queueing.
- Root Cause association ranking, Predictive Quality Intelligence, analytics, and ReportLab PDF inspection reports.

---

## 2. Backend Technology Stack

- **Runtime**: Python `3.11+` (pin exact version in `backend/requirements.txt` / runtime setup)
- **Web Framework**: FastAPI + Uvicorn + Pydantic v2
- **Database & ORM**: PostgreSQL + SQLAlchemy 2 + Alembic migrations (Supabase may host PostgreSQL/Auth/Storage; FastAPI owns the API contract)
- **PDF Generation**: ReportLab
- **Image / AI / Analytics Integration**: OpenCV, Pillow, PyTorch, Ultralytics YOLO (license-checked), Anomalib / PatchCore, pandas, NumPy, Scikit-learn (XGBoost only when justified by data volume & evaluation)
- **Testing**: `pytest` + `httpx`

---

## 3. Architecture Summary

```text
FastAPI (/api/v1) ──▶ Pydantic v2 Schemas ──▶ Service Layer ──▶ Repositories ──▶ PostgreSQL (UUID PKs)
                                                   │
                                                   ├──▶ Object Storage (storage_key + signed URLs)
                                                   ├──▶ AI/ML Adapters (ai-model/ YOLO + PatchCore)
                                                   ├──▶ Deterministic Quality & Severity Engine
                                                   └──▶ ReportLab PDF Builder + Workers
```

Detailed diagrams and lifecycle flows are documented in [../docs/backend/BACKEND_ARCHITECTURE.md](../docs/backend/BACKEND_ARCHITECTURE.md).

---

## 4. Folder Organization & Ownership

> **Note**: Implemented backend packages exist under `backend/app/`; the table below records folder ownership. Current verified scope and gaps are tracked in [../docs/backend/BACKEND_PROGRESS.md](../docs/backend/BACKEND_PROGRESS.md) and [../docs/TEST_REPORT.md](../docs/TEST_REPORT.md).

| Path | Purpose | Contents | Owner | Phase |
| :--- | :--- | :--- | :--- | :--- |
| `backend/README.md` | Service overview & setup guide | Architecture, setup, run, API, testing, troubleshooting | Dev 1 (Shoaib) | Phase 1 (Ready) |
| `backend/AGENTS.md` | Backend AI agent manual | Mandatory reading, boundaries, continuous tracking rules | Dev 1 (Shoaib) | Phase 1 (Ready) |
| `backend/.env.example` | Backend env template | Safe example variables for DB, storage, CORS, auth, AI | Dev 1 (Shoaib) | Phase 1 (Ready) |
| `backend/requirements.txt` | Python dependency manifest | Pinned FastAPI, SQLAlchemy, Alembic, ReportLab, pytest, etc. | Dev 1 (Shoaib) | Phase 3 |
| `backend/alembic.ini` | Alembic CLI config | Migration script location & logging config | Dev 1 (Shoaib) | Phase 6 |
| `backend/app/` | FastAPI application package | Core config/DB models, schemas, repositories, domain services, workers, AI adapters, and API endpoints | Dev 1 (Shoaib) | Implemented |
| `backend/app/main.py` | ASGI entrypoint | FastAPI app, middleware, CORS, `/health`, `/api/v1` router | Dev 1 (Shoaib) | Phase 7 |
| `backend/app/api/` | HTTP route layer | `deps.py`, `v1/router.py`, domain `v1/endpoints/*` | Dev 1 (Shoaib) | Phase 7–21 |
| `backend/app/core/` | Core infra | `config.py`, `logging.py`, `security.py`, `exceptions.py` | Dev 1 (Shoaib) | Phase 3, 7, 22 |
| `backend/app/db/` | Database setup | `base.py`, `session.py`, `seed.py` | Dev 1 (Shoaib) | Phase 4 & 6 |
| `backend/app/models/` | ORM models | SQLAlchemy 2 models for all 16 PostgreSQL tables | Dev 1 (Shoaib) | Phase 5 |
| `backend/app/schemas/` | Validation schemas | Pydantic v2 request/response envelopes & DTOs | Dev 1 (Shoaib) | Phase 7–21 |
| `backend/app/repositories/` | DB queries | Factory-scoped, paginated query repositories | Dev 1 (Shoaib) | Phase 8–21 |
| `backend/app/services/` | Business logic | `products`, `batches`, `inspections`, `quality_rules`, `review`, `analytics`, `root_cause`, `prediction`, `reports`, optional `copilot`, `storage` | Dev 1 (Shoaib) | Phase 8–21 |
| `backend/app/integrations/ai_model/` | AI adapter layer | `known_defects`, `anomaly`, `preprocessing`, `measurement`, `orchestrator` | Dev 1 (Shoaib — AI/ML integration coordination) | Phase 12–15 |
| `backend/app/workers/` | Background tasks | Inspection & PDF report job execution | Dev 1 (Shoaib) | Phase 11 & 21 |
| `backend/migrations/` | Alembic migrations | `env.py` and versioned schema migrations | Dev 1 (Shoaib) | Phase 6 |
| `backend/storage/` | Local dev storage | Safe local fallback artifact storage (gitignored binaries) | Dev 1 (Shoaib) | Phase 10 |
| `backend/tests/` | Automated tests | `unit/`, `integration/`, `ml/` tests (coordinated with `../tests/backend-tests/`) | Dev 1 (Shoaib) | Phase 23 |

---

## 5. Installation (Python 3.11+)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

---

## 6. Environment Configuration

Copy `backend/.env.example` to `backend/.env` (never commit `backend/.env`):
- `APP_ENV`, `APP_NAME`, `API_V1_PREFIX=/api/v1`, `LOG_LEVEL`
- `DATABASE_URL` (PostgreSQL required; SQLite is rejected by `app/core/config.py`)
- `TEST_DATABASE_URL` (isolated PostgreSQL test database used when `APP_ENV=test`)
- `SECRET_KEY` (required, minimum 16 chars; placeholder rejected in staging/production)
- `CORS_ORIGINS` (explicit Frontend origin allowlist, e.g., `http://localhost:5173`)
- `STORAGE_BACKEND` (`local` or `supabase`), `MAX_UPLOAD_SIZE_MB`

---

## 7. Database Setup (PostgreSQL + Alembic)

```powershell
# 1. Ensure PostgreSQL is running and DATABASE_URL in backend/.env points to an existing database
cd backend

# 2. Apply migrations
alembic upgrade head

# 3. Verify current revision
alembic current

# 4. Run idempotent development/demo seed (products, demo factory/admin, rule v1 — no fake predictions)
python -m app.db.seed

# Optional offline DDL preview (does not require live PostgreSQL):
alembic upgrade head --sql
```

---

## 8. Running the FastAPI Server

```powershell
cd backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify liveness/readiness:
```powershell
curl http://localhost:8000/health
```

---

## 9. API Documentation

Once the FastAPI server is running:
- Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
- OpenAPI JSON (live & static): `http://localhost:8000/openapi.json` and [openapi.json](openapi.json) (`53` paths, `167` schemas, `298,665` bytes)
- Canonical Contract: [../docs/shared/API_CONTRACT.md](../docs/shared/API_CONTRACT.md)

---

## 10. Testing

```powershell
cd backend
python -m pytest -v -rs
```
- Offline-safe unit tests run without a live database. Full verification uses PostgreSQL `16.16` `manufacturing_inspection_test` (`backend/.env` supplies local URLs; SQLite is never used as a fallback).
- Latest observed full run: **`76 passed, 1 warning in 123.56s`**, `0` failed, `0` skipped. A separate 12-step synthetic-fixture demo is run from `backend/` with `APP_ENV=test` and `PYTHONPATH=.` via `python scripts/run_public_demo_e2e.py`.

---

## 11. AI Model Integration

- Backend integrates with the `ai-model/` pipeline through `backend/app/integrations/ai_model/` (coordinated by Developer 1 — Shoaib Pathan). Real local CPU checks verified pretrained COCO `yolo26s.pt`/`yolo26s.onnx` (general object detector, **not** a defect model), `WideResNet50-2` layer2+3 ONNX features, and 8 approved profile-isolated PatchCore memory banks. No defect-specific YOLO checkpoint exists and no product family is `READY`.
- Known defect confidence (`confidence`), unknown anomaly score (`anomaly_score`), and quality score (`quality_score`) are strictly separated.
- Missing model outputs remain `null`; physical area (`affected_area_mm2`) remains `null` without verified camera calibration.
- See [../docs/backend/API_INTEGRATION.md](../docs/backend/API_INTEGRATION.md) for full integration contracts.

---

## 12. Troubleshooting

- **PostgreSQL connection refused**: Verify `DATABASE_URL` in `backend/.env` and ensure PostgreSQL / Supabase is reachable.
- **413 Payload Too Large**: Check `MAX_UPLOAD_SIZE_MB` in `backend/.env`.
- **400 Malformed Image**: Ensure uploaded image passes MIME, extension, and Pillow/OpenCV decode validation.
- **AI model unavailable warnings**: Verify model weights/artifacts exist and `YOLO_MODEL_PATH` / `PATCHCORE_ARTIFACTS_DIR` point to valid files. Do not mask missing weights with fake predictions.

---

## 13. Documentation References

- [backend/AGENTS.md](AGENTS.md)
- [../docs/shared/API_CONTRACT.md](../docs/shared/API_CONTRACT.md)
- [../docs/backend/BACKEND_ARCHITECTURE.md](../docs/backend/BACKEND_ARCHITECTURE.md)
- [../docs/backend/BACKEND_PLAN.md](../docs/backend/BACKEND_PLAN.md)
- [../docs/backend/BACKEND_PROGRESS.md](../docs/backend/BACKEND_PROGRESS.md)
- [../docs/backend/API_INTEGRATION.md](../docs/backend/API_INTEGRATION.md)
- [../docs/backend/BACKEND_TASKS.md](../docs/backend/BACKEND_TASKS.md)
