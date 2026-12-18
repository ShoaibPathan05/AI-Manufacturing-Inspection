# Backend Application Package (`backend/app/`)

This directory holds the FastAPI backend source code organized according to [../../docs/backend/BACKEND_ARCHITECTURE.md](../../docs/backend/BACKEND_ARCHITECTURE.md) and [../../docs/backend/BACKEND_PLAN.md](../../docs/backend/BACKEND_PLAN.md):

- `main.py` — FastAPI application entrypoint, middleware (`request_id`, CORS), `/health`, lifespan shutdown cache cleanup (`reset_inference_orchestrator()`, `reset_storage_backend()`, `reset_rate_limiter()`, `reset_engine()`), and `/api/v1` router mount
- `api/` — `deps.py` (`DBSession`, `PaginationDep`, `RequestIdDep`, `StorageDep`, `CurrentContextDep`, `SupervisorContextDep`, `ReviewerContextDep`) and `v1/endpoints/*` (`storage`, `dashboard`, `products`, `batches`, `inspections`, `reviews`, `root_cause`, `analytics`, `reports`, `settings`)
- `core/` — `config.py`, `logging.py`, `exceptions.py`, `security.py` (`AUTH_MODE=demo|jwt|supabase_jwt`, RBAC, sliding-window rate limiter)
- `db/` — `base.py`, `session.py`, `seed.py`
- `models/` — SQLAlchemy 2 UUID-keyed ORM models for all 16 tables + additive contract alignment columns (`0002_contract_alignment_columns`)
- `schemas/` — Pydantic v2 request/response envelopes and DTOs (`common`, `product`, `batch`, `inspection`, `quality_rules`, `review`, `analytics`, `report`)
- `repositories/` — Factory-scoped paginated data access (`common`, `product_repo`, `batch_repo`, `inspection_repo`, `quality_rule_repo`)
- `services/` — Domain services (`products`, `batches`, `inspections` + `upload_validator` + `severity`, `quality_rules`, `review`, `root_cause`, `prediction`, `analytics`, `reports` + `pdf_builder`, `storage`)
- `integrations/ai_model/` — Modular AI adapter interfaces (`contracts`, `preprocessing`, `known_defects`, `anomaly`, `measurement`, `orchestrator`) reporting honest `"unavailable"` without weights/runtime
- `workers/` — Retry-safe async background execution (`inspection_worker`, `report_worker`)

**Current verified status**: `18 / 24` implementation phases `VERIFIED` (`60 passed` in backend test suite against PostgreSQL `16.16`; live Uvicorn HTTP probe `200 OK`). Live `ai-model/` weights, cloud Supabase credentials, `frontend/` E2E integration, and Dev 2 formal contract sign-off remain open externally. See [../../docs/backend/BACKEND_PROGRESS.md](../../docs/backend/BACKEND_PROGRESS.md).
