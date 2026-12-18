# Backend & Database Service (`backend/`)

- **Owner**: Developer 2 — Backend Developer 2 (Backend & Database)
- **Status**: `NOT INITIALIZED` (Documentation & directory placeholder only)

## Purpose
Contains the REST API server, database models and persistence layer, image upload/validation logic, AI inference integration wrapper, Quality Score (`0–100`) and `PASS`/`FAIL` decision engine, inspection history queries, and automated inspection report generator.

## Planned Structure (`PROPOSED`)
- `app/main.py` — API entrypoint & CORS/static media setup
- `app/models.py` — Database ORM models (`Products`, `Inspections`, `DefectResults`, `InspectionReports`)
- `app/schemas.py` — Request/response validation schemas
- `app/routes/` — Inspection, Dashboard, History, and Report endpoints
- `app/services/` — Scoring engine, AI adapter, report builder, file storage
- `uploads/` — Local uploaded & annotated images (gitignored)
- `requirements.txt` — Backend dependencies (once tech stack is confirmed)

## Documentation References
- [../docs/08_DATABASE_DESIGN.md](../docs/08_DATABASE_DESIGN.md)
- [../docs/09_API_DOCUMENTATION.md](../docs/09_API_DOCUMENTATION.md)
- [../docs/backend/BACKEND_PLAN.md](../docs/backend/BACKEND_PLAN.md)
- [../docs/backend/BACKEND_PROGRESS.md](../docs/backend/BACKEND_PROGRESS.md)
- [../docs/backend/API_INTEGRATION.md](../docs/backend/API_INTEGRATION.md)
