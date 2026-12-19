# DATABASE_DOCUMENTATION.md — PostgreSQL Schema, Migrations, and Data Governance

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)  
> **Status**: `VERIFIED` against local PostgreSQL `16.16` (`manufacturing_inspection` dev; `manufacturing_inspection_test` isolated test DB).  
> **Alembic Head**: `0006_video_inspection_tables` (linear migration chain `0001` -> `0006`; no migration deleted or rewritten).  
> **Schema**: `31` application tables plus `alembic_version` (`32` public-schema tables total). All primary keys are UUID (`uuid.UUID`); all timestamps are timezone-aware UTC.  
> **Secrets**: Connection URLs are configured only in gitignored `backend/.env`. Never commit or print real credentials.

---

## 1. Migration Chain (Verified)

| Revision | Purpose | Verified |
| :--- | :--- | :--- |
| `0001_initial_schema` | Core 16 manufacturing inspection tables (factories, users, products, batches, production lines, machines, cameras, sensor readings, inspections, defects, model_runs, quality rules, reviews, feedback, reports, etc.) | Applied on dev + test DBs |
| `0002_contract_alignment_columns` | Additive API contract columns (`inspection_reviews.previous_*`, report metadata, product review state, etc.) | Applied on dev + test DBs |
| `0003_storage_bucket_metadata` | Local/Supabase portable storage metadata columns (`storage_provider`, `storage_bucket`, `metadata`, `storage_objects`) | Applied on dev + test DBs |
| `0004_governance_registry` | Governance & registry tables: `roles`, `permissions`, `role_permissions`, `audit_logs`, `system_config`, `model_registry`, `model_versions`, `dataset_registry`, `dataset_provenance`, `product_families`; additive password/RBAC/registry columns | Applied on dev + test DBs |
| `0005_user_password_hash` | Adds `users.password_hash` for local PBKDF2-HMAC-SHA256 credentials (JWT auth) | Applied on dev + test DBs |
| `0006_video_inspection_tables` | Conveyor-belt video inspection: `video_inspections`, `tracked_products`, `inspection_images`, `anomaly_results` | Applied on dev + test DBs |

Verify with:

```powershell
cd backend
alembic current   # 0006_video_inspection_tables (head)
alembic heads     # 0006_video_inspection_tables (head)
```

**Protection rules followed**: Dev DB `manufacturing_inspection` was never dropped/reset. Tests use `manufacturing_inspection_test` and refuse non-test database names.

---

## 2. Complete Table Inventory (31 Application Tables + `alembic_version` = 32 Public Tables)

### 2.1 Identity, RBAC, Audit, Configuration (8)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `factories` | Multi-factory tenant root | `id`, `name`, `settings` (JSONB), `created_at` |
| `users` | Factory-scoped users + role + password hash | `id`, `factory_id` (FK), `name`, `email`, `role` (`admin|supervisor|operator|inspector`), `active`, `password_hash` |
| `roles` | Seeded RBAC role catalog | `id`, `name`, `display_name`, `description` |
| `permissions` | Seeded permission codes (`resource:action`) | `id`, `code`, `resource`, `action`, `description` |
| `role_permissions` | Role-to-permission mapping | `id`, `role_id` (FK), `permission_id` (FK) |
| `audit_logs` | Append-only admin/security audit trail | `id`, `factory_id`, `actor_user_id`, `action`, `resource_type`, `resource_id`, `request_id`, `ip_address`, `outcome`, `details` (JSONB) |
| `system_config` | Editable non-secret config overrides | `id`, `config_key` (unique), `value` (JSONB), `description`, `updated_by` |
| `product_families` | 6-family registry mirror (synced from YAML) | `id`, `family_key`, `display_name`, `inspection_config`, `reference_dataset_status`, `model_readiness_status` |

### 2.2 Product, Reference, Batch & Line Data (7)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `products` | Product inspection profiles | `id`, `factory_id`, `product_code` (unique per factory), `name`, `category`, `inspection_criteria` (JSONB), `reference_profile_status` (`not_ready|building|ready|failed`), `active` |
| `product_reference_images` | Uploaded normal/reference images (`REF-01`) | `id`, `product_id` (FK), `storage_key`, `image_type`, `storage_provider`, `storage_bucket`, `metadata` |
| `batches` | Production batches | `id`, `factory_id`, `product_id` (FK), `batch_code` (unique per factory), `production_line_id`, `status`, timestamps |
| `production_lines` | Line definitions | `id`, `factory_id`, `name`, `code`, `active` |
| `machines` | Line machines | `id`, `production_line_id`, `name`, `machine_code`, `machine_type`, `active` |
| `cameras` | Line cameras (no plaintext secrets) | `id`, `production_line_id`, `name`, `source_type`, `config_secret_ref`, `active` |
| `sensor_readings` | Machine telemetry time series | `id`, `machine_id`, `metric_name`, `numeric_value`, `unit`, `recorded_at` |

### 2.3 Inspection, Defects, Reviews, Evidence (7)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `inspections` | Inspection aggregate | `id`, `factory_id`, `product_id`, `batch_id`, `source`, `status`, `decision` (`PASS|FAIL|MANUAL_REVIEW`), `quality_score`, `quality_rule_version`, `review_state`, `score_breakdown` (JSONB), `error_message`, `image_metadata` (JSONB) |
| `inspection_images` | Original/annotated/heatmap/crop image metadata | `id`, `inspection_id`, `image_role`, `storage_key`, `storage_provider`, `storage_bucket`, `content_type`, `size_bytes`, `sha256`, `width`, `height`, `metadata` |
| `defects` | Raw model/human defect records | `id`, `inspection_id`, `defect_type`, `source` (`known_model|anomaly_model|human_review`), `severity`, `confidence` (YOLO only), `anomaly_score` (PatchCore only), `bbox` (JSONB `0..1`), `affected_area_px`, `affected_area_ratio`, `affected_area_mm2` (null without calibration), `evidence_storage_key`, `heatmap_storage_key` |
| `anomaly_results` | PatchCore per-inspection anomaly run output | `id`, `inspection_id`, `defect_id`, `model_name`, `model_version`, `inference_status`, `anomaly_score`, `anomaly_threshold`, `is_anomalous`, `bbox`, `affected_area_px`, `heatmap_storage_key`, `metadata` |
| `model_runs` | Per-model execution record (YOLO/PatchCore independently traceable) | `id`, `inspection_id`, `model_name`, `model_version`, `inference_status`, `parameters`, `warnings`, `duration_ms` |
| `inspection_reviews` | Immutable human-in-the-loop review audit | `id`, `inspection_id`, `reviewer_id`, `action`, `corrected_defect_type`, `corrected_severity`, `reason`, `defect_id`, `previous_defect_type`, `previous_severity`, `previous_decision` |
| `feedback_dataset_items` | Offline feedback queue (never auto-retrains) | `id`, `review_id`, `image_storage_key`, `label_status`, `dataset_version`, `included_in_training` (false) |

### 2.4 Quality Rules & Reports (2)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `quality_rule_versions` | Versioned deterministic decision thresholds | `id`, `factory_id`, `version`, `rules` (JSONB), `active_from`, `created_by` |
| `reports` | PDF report jobs + metadata | `id`, `factory_id`, `requested_by`, `filters`, `status`, `storage_key`, `report_type`, `inspection_id`, `storage_provider`, `storage_bucket`, `report_metadata` |

### 2.5 Model & Dataset Governance Registry (2)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `model_registry` | Logical model family entry | `id`, `model_id`, `model_name`, `model_type`, `framework`, `description`, `current_version`, `status`, `metadata` |
| `model_versions` | Versioned artifact manifests with checksums and metrics | `id`, `model_registry_id`, `version`, `artifact_format`, `artifact_path`, `artifact_checksum`, `artifact_size_bytes`, `product_families`, `product_profiles`, `camera_views`, `input_width`, `input_height`, `preprocessing_version`, `framework_version`, `defect_class_mapping`, `dataset_version`, `training_date`, `validation_metrics` (JSONB), `calibrated_thresholds` (JSONB), `status` (`draft|validated|approved|rejected`), `notes` |

### 2.6 Dataset Registry & Provenance (2)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `dataset_registry` | Approved dataset license/availability mirror from `ai-model/configs/public_datasets_registry.yaml` | `id`, `dataset_key` (unique), `display_name`, `original_publisher`, `source_url`, `doi`, `dataset_version`, `product_families`, `annotation_type`, `status`, `license_name`, `license_url`, `license_verified`, `commercial_use_allowed`, `download_approved_by_user`, `expected_checksum`, `expected_size_bytes`, `notes` |
| `dataset_provenance` | Chronological acquisition/verification evidence | `id`, `dataset_registry_id`, `action`, `source_url`, `archive_filename`, `checksum_sha256`, `file_size_bytes`, `relative_path`, `details` (JSONB), `verified_at` |

### 2.7 Local/Supabase Portable Storage Metadata (1)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `storage_objects` | Registry of stored objects across local/Supabase providers | `id`, `storage_key` (unique), `storage_provider`, `storage_bucket`, `object_key`, `purpose`, `content_type`, `size_bytes`, `sha256`, `factory_id`, `related_entity_type`, `related_entity_id`, `metadata` |

### 2.8 Video Inspection Pipeline (2)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `video_inspections` | Uploaded conveyor-belt video jobs | `id`, `factory_id`, `product_id`, `uploaded_by`, `product_family`, `storage_key`, `duration_seconds`, `fps`, `total_frames`, `sampled_frames`, `frames_inspected`, `status`, `progress_percent`, `total_products_detected`, `passed_count`, `failed_count`, `manual_review_count`, `tracking_failures_count`, `summary_json`, `report_id` |
| `tracked_products` | Per-tracked-product inspection results in video | `id`, `video_inspection_id`, `tracking_label`, `inspection_id`, `first_timestamp_sec`, `last_timestamp_sec`, `best_frame_index`, `bbox`, `product_family`, `tracking_status`, `crop_storage_key`, `annotated_storage_key`, `heatmap_storage_key`, `quality_score`, `anomaly_score`, `decision`, `scoring_breakdown`, `model_info` |

---

## 3. Enums and Invariants

| Domain | Allowed Values | Invariant |
| :--- | :--- | :--- |
| `Decision` | `PASS`, `FAIL`, `MANUAL_REVIEW` | Owned exclusively by backend quality rules. Unknown anomaly/unavailable/disagreement => `MANUAL_REVIEW`. |
| `InspectionStatus` | `queued`, `processing`, `completed`, `failed` | `POST /inspections` persists `queued` and returns `202`. |
| `DefectSource` | `known_model`, `anomaly_model`, `human_review` | Human review never overwrites raw model rows. |
| `Severity` | `low`, `medium`, `high`, `critical` | Critical defect forces `FAIL` or `MANUAL_REVIEW` per active rules. |
| `ReviewAction` | `confirm_defect`, `false_positive`, `correct_defect_type`, `change_severity`, `accept_with_reason` | Appends row; queues feedback item. |
| `ReferenceProfileStatus` | `not_ready`, `building`, `ready`, `failed` | Reference uploads do not auto-mark `ready`. |
| `ModelVersionStatus` | `draft`, `validated`, `approved`, `rejected` | Only `approved` manifests with matching checksum are resolved by runtime adapters. |
| `NormalizedBBox` | `{x, y, width, height}` in `[0, 1]` | Validated server-side; never pixel coordinates. |
| Physical area | `affected_area_mm2` | `null` unless camera calibration (`calibrated: true`, `mm_per_px > 0`) is supplied. |
| Metrics separation | `confidence` vs `anomaly_score` vs `quality_score` | Never merged or converted into one another; missing outputs are `null`, never `0`. |

---

## 4. Registry Synchronization

- `POST /api/v1/admin/registries/sync` (admin role) mirrors:
  - Approved `ai-model/manifests/*.json` manifests into `model_registry` + `model_versions` (with live SHA-256 verification and status).
  - Approved dataset entries from `ai-model/configs/public_datasets_registry.yaml` into `dataset_registry` + `dataset_provenance`.
- Runtime readiness endpoints verify artifacts live from disk/manifests; registry sync is for durable SQL audit/mirroring.
- Development DB seeded baseline: 1 factory, 2 demo users, 4 products, 3 inspections, 2 defects, 2 reports, 3 dataset registry rows, 1 video inspection. Tests create and clean up their own rows in `manufacturing_inspection_test`.

---

## 5. Connection & Safety Configuration

| Variable | Purpose | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | Dev PostgreSQL connection | `postgresql+psycopg2://...` required; SQLite rejected by config validation |
| `TEST_DATABASE_URL` | Isolated pytest database | Loaded by `backend/tests/conftest.py`; test code refuses non-test database names |

SQLAlchemy 2 pooled engine with pre-ping, `session_scope` transaction helper, and `check_database_connectivity()` for `/health` and `/admin/system-health`. Logging redacts database URLs and secrets.

---

## 6. Real vs Mock/Synthetic Data

- **Real persisted data**: dev/test DB seeded factories/users/products/inspections/defects/reports/video job, plus after `POST /admin/registries/sync` real approved manifest and dataset provenance rows.
- **Test doubles**: API tests create ephemeral test rows in `manufacturing_inspection_test` and cleanup; never written to dev DB.
- **Synthetic fixtures**: `demo_catalog` synthetic demo images are generated in memory, clearly labeled `sample_origin=synthetic_demo_fixture` and are not stored in database tables.
- **Supabase**: Not active. Database schema remains portable PostgreSQL for future Supabase migration (see [FUTURE_SUPABASE_MIGRATION.md](FUTURE_SUPABASE_MIGRATION.md)).
