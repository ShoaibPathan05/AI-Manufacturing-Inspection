# Supabase Cloud Storage Setup & Verification Guide

> **Owner**: Developer 1 — Shoaib Pathan  
> **Architecture**: PostgreSQL (`manufacturing_inspection` / `manufacturing_inspection_test`) stays local/central with FastAPI; object media & PDFs abstract across `LocalStorageBackend` (`local`) and `SupabaseStorageBackend` (`supabase`).  
> **Current Live Status**: `IMPLEMENTED` + `TESTED_WITH_MOCKS` (`VERIFIED_WITH_LIVE_SUPABASE` blocked until live project URL + service-role key are added to gitignored `backend/.env`).

---

## 1. Private Bucket Architecture (4 Buckets)

| Env Setting | Default Private Bucket | Object Path Layout | Allowed MIME Types |
| :--- | :--- | :--- | :--- |
| `SUPABASE_BUCKET_INSPECTION_IMAGES` | `inspection-images` | `{factory_id}/{product_id}/{batch_id_or_unassigned}/{inspection_id}/original{ext}` | `image/jpeg`, `image/png`, `image/webp` |
| `SUPABASE_BUCKET_REFERENCE_IMAGES` | `reference-images` | `{factory_id}/{product_id}/{reference_id}/image{ext}` | `image/jpeg`, `image/png`, `image/webp` |
| `SUPABASE_BUCKET_INSPECTION_EVIDENCE` | `inspection-evidence` | `{inspection_id}/yolo_annotated.jpg`, `{inspection_id}/patchcore_anomaly_map.png` | `image/jpeg`, `image/png`, `image/webp` |
| `SUPABASE_BUCKET_INSPECTION_REPORTS` | `inspection-reports` | `{inspection_id}/report.pdf` *(or `summary/{factory_id}/{report_id}/report.pdf`)* | `application/pdf` |

All buckets MUST be created **private (`public: false`)**. Access happens exclusively via time-limited signed URLs (`SIGNED_URL_EXPIRE_SECONDS`, default `900s`).

---

## 2. Environment Configuration (`backend/.env`)

Keep secrets strictly inside `backend/.env` (Git-ignored; never commit or expose in frontend/chat):

```env
STORAGE_BACKEND=supabase
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key-backend-only>
SUPABASE_BUCKET_INSPECTION_IMAGES=inspection-images
SUPABASE_BUCKET_REFERENCE_IMAGES=reference-images
SUPABASE_BUCKET_INSPECTION_EVIDENCE=inspection-evidence
SUPABASE_BUCKET_INSPECTION_REPORTS=inspection-reports
```

---

## 3. PostgreSQL Metadata Tracking (Alembic `0003_storage_bucket_metadata`)

Metadata is stored directly in existing PostgreSQL tables (preserving all 16 schema tables):
- `product_reference_images`: `storage_provider`, `storage_bucket`, `storage_key`, `metadata` JSONB (`size_bytes`, `sha256`, `content_type`, `object_key`), `product_id`, `created_at`
- `inspections`: `storage_provider`, `storage_bucket`, `image_storage_key`, `image_metadata` JSONB (`provider`, `bucket`, `object_key`, `file_type`, `size_bytes`, `sha256`, `product_id`, `batch_id`, `inspection_id`, `created_at`)
- `defects`: `evidence_storage_key`, `heatmap_storage_key`, `artifact_metadata` JSONB
- `reports`: `storage_provider`, `storage_bucket`, `storage_key`, `report_metadata` JSONB

---

## 4. Provision & Verify Live Supabase Storage

Once `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are added to `backend/.env`:

```powershell
Set-Location backend
python scripts/setup_supabase_buckets.py --verify-roundtrip
```

That idempotently creates the 4 private buckets and verifies real upload, download, signed URL issuance, and delete cleanup.
