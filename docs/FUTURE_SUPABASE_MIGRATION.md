# FUTURE_SUPABASE_MIGRATION.md — Deferred Cloud Migration Plan

> **Status**: `DOCUMENT_ONLY (DEFERRED — NO SUPABASE ACTIVATION)`  
> **Active Local Configuration**: `STORAGE_BACKEND=local`, local PostgreSQL 16.16 (`manufacturing_inspection` / `manufacturing_inspection_test`), `AUTH_MODE=demo` (default) or local `AUTH_MODE=jwt`. No Supabase project, credentials, or cloud uploads were created or verified.  
> **Rule**: The current hackathon application runs 100% locally without Supabase, cloud credentials, or internet access after setup.

---

## 1. Modular Architecture Already in Place

1. **Storage Adapter (`backend/app/services/storage/`)**:
   - `StorageBackend` abstract interface (`base.py`) decouples all routers and workers from storage implementation.
   - `LocalStorageBackend` (`local_storage.py`) is active when `STORAGE_BACKEND=local` (verified upload/retrieve/delete/path-traversal security tests).
   - `SupabaseStorageBackend` (`supabase_storage.py`) exists behind the same interface for future activation; live cloud verification is **NOT DONE**.
   - PostgreSQL migration `0003_storage_bucket_metadata` tracks `storage_provider`, `storage_bucket`, `storage_key`, `file_size_bytes`, and `content_type`.

2. **Database (`PostgreSQL 16.16` + `SQLAlchemy 2` + `Alembic`)**:
   - Current local schema has **31 application tables plus `alembic_version` (`32` public-schema tables total)** across migrations `0001_initial_schema` → `0006_video_inspection_tables (head)`; all use UUID primary keys and standard PostgreSQL types (`JSONB`, `UUID`, `DateTime(timezone=True)`), compatible with Supabase PostgreSQL.
   - Governance tables (`model_registry`, `model_versions`, `dataset_registry`, `dataset_provenance`, `audit_logs`, `role_permissions`, `system_config`, `storage_objects`, `video_inspections`, `tracked_products`) are additive and portable.

3. **Authentication (`backend/app/core/security.py`, `backend/app/api/v1/endpoints/auth.py`)**:
   - `AUTH_MODE` already supports `"demo"`, `"jwt"`, and `"supabase_jwt"` claims resolution.
   - Local JWT auth is functional: PBKDF2-HMAC-SHA256 password hashes (260k iterations), HS256 JWT with `jti`, logout revocation, role/permission RBAC (`admin`, `supervisor`, `operator`, `inspector`), multi-factory scoping, and login/register/logout endpoints return `404` in `AUTH_MODE=demo` (OQ-01).
   - `supabase_jwt` claims resolution is code-only; no Supabase project or JWKS verification was executed.

---

## 2. Future Migration Procedure (When Cloud Deployment Is Approved)

1. **Provision Supabase Project**:
   - Create a Supabase project and obtain `DATABASE_URL` (pooled PostgreSQL connection string), `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`.
   - Never commit these secrets to Git; store them only in `backend/.env` or secret manager.

2. **Database Migration**:
   - Point `DATABASE_URL` in `backend/.env` to the Supabase PostgreSQL URI (never commit it).
   - Run `alembic upgrade head` inside `backend/` to apply `0001_initial_schema` through `0006_video_inspection_tables`.
   - Verify `alembic current` reports `0006_video_inspection_tables (head)` and all **31 application tables plus `alembic_version`** exist.

3. **Private Storage Buckets**:
   - Create the 4 private buckets (`inspection-images`, `reference-images`, `inspection-evidence`, `inspection-reports`) using `backend/scripts/setup_supabase_buckets.py`.
   - Set `STORAGE_BACKEND=supabase` in `backend/.env` with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` supplied only through environment/secret manager.
   - Signed URLs are issued by `SupabaseStorageBackend.get_signed_url()` with `SIGNED_URL_EXPIRE_SECONDS=900`.
   - Re-run storage tests against a staging project before cutover; this path is **unverified locally**.

4. **Authentication**:
   - Configure `AUTH_MODE=supabase_jwt` and verify JWT verification against the Supabase JWT secret / JWKS (currently code-only).
   - Optionally migrate local `users` rows later; local `jwt` auth remains the verified default for the hackathon.

5. **AI/ML Scaling (future)**:
   - Move `ai-model/manifests` and approved artifacts to object storage with checksum verification preserved.
   - Keep `model_registry` / `model_versions` / `dataset_registry` / `dataset_provenance` tables in sync via the existing `POST /api/v1/admin/registries/sync` flow.
   - Multi-factory deployment stays factory-scoped by `factory_id`; no cross-factory data sharing is implemented now.

6. **Verification**:
   - Run `pytest` against a dedicated test/staging database and verify upload, signed URL retrieval, inspection processing, report generation/download, video ingestion, and admin registry sync end-to-end.
   - Update `TEST_REPORT.md` and `KNOWN_LIMITATIONS.md` with observed cloud results only; never claim cloud verification before it runs.

---

## 3. Configuration Required Only When Migration Is Approved

| Variable | Purpose | Local Default / Current State |
| :--- | :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string | Local PostgreSQL 16.16 (`manufacturing_inspection`) |
| `TEST_DATABASE_URL` | Isolated pytest database | Local `manufacturing_inspection_test` |
| `STORAGE_BACKEND` | `local` or `supabase` | `local` (active) |
| `SUPABASE_URL` | Supabase project URL | Empty / not configured |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side storage key | Empty / not configured |
| `AUTH_MODE` | `demo`, `jwt`, or `supabase_jwt` | `demo` (default) or `jwt` (tested locally) |
| `SECRET_KEY` | Local JWT signing secret | Local `.env` only (never committed) |
| `SIGNED_URL_EXPIRE_SECONDS` | Signed URL TTL | `900` |

**No Supabase project was created. No cloud credentials were requested or stored. Local-first execution remains the only verified deployment mode.**
