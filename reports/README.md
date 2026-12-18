# Inspection Reports Directory (`reports/`)

- **Owner**: Developer 1 — Shoaib Pathan (Backend & Database)
- **Status**: Empty working directory reserved for generated runtime report artifacts (`BE-21` ReportLab PDF builder & report endpoints implemented and verified in `backend/app/services/reports/`)

## Purpose
Stores automated inspection report artifacts (e.g., generated PDF exports) produced at runtime by the backend report service for completed inspections, or remains empty when objects are persisted under the configured storage backend (`backend/storage/` locally or Supabase Storage in cloud environments).

## Guidelines
- Generated report files (`*.pdf`, `*.html`, `*.json`) are gitignored by default so local test runs do not pollute Git history.
- Active report request/response contracts and signed download URLs are specified in [../docs/shared/API_CONTRACT.md](../docs/shared/API_CONTRACT.md) and [../docs/backend/API_INTEGRATION.md](../docs/backend/API_INTEGRATION.md) (superseding legacy [../docs/08_DATABASE_DESIGN.md](../docs/08_DATABASE_DESIGN.md) and [../docs/09_API_DOCUMENTATION.md](../docs/09_API_DOCUMENTATION.md)).
