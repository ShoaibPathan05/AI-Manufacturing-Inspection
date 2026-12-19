# TEST_REPORT.md — Executed Verification Evidence

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)
> **Date**: 2026-12-19
> **Scope**: Local-first FastAPI backend, PostgreSQL `16.16`, approved datasets and memory banks, CPU ONNX/PatchCore inference, and local demo orchestration.
> **Rule**: Only commands and results actually executed are recorded. Frontend tests, live browser E2E, live Supabase checks, and GPU fine-tuning were not executed and are not claimed.

---

## 1. Test Runs and Observed Results

| Check | Exact Scope / Command | Observed Result |
| :--- | :--- | :--- |
| Backend full suite | From `backend/`: `python -m pytest -q -rs -p no:cacheprovider` against `manufacturing_inspection_test` (PostgreSQL `16.16`) | **`76 passed, 1 warning in 123.56s`**; `0` failed, `0` skipped |
| `ai-model` unit/pipeline suite | `$env:PYTHONPATH="ai-model/src"; ai-model\.venv\Scripts\python.exe -m pytest -q -rs -p no:cacheprovider ai-model/tests` | **`15 passed in 48.46s`**; `0` failed, `0` skipped |
| Target governance/readiness suite | `backend/tests/integration/test_governance_and_api_completeness.py` against `manufacturing_inspection_test` | **`4 passed, 1 warning in 45.55s`** |
| Python compile check | From `backend/`: `python -m compileall -q app tests migrations` | Exit `0` |
| OpenAPI snapshot | Verified `backend/openapi.json` from `create_app().openapi()` | `53` paths, `167` component schemas, `298,665` bytes |
| 12-step local demo | From `backend/`, `APP_ENV=test`, `PYTHONPATH=.`: `python scripts/run_public_demo_e2e.py` | Exit `0`; returns `product_families_count=6`, `selected_family=electronic_pcbs`, `sample_origin=synthetic_demo_fixture`, `is_real_dataset=false`, `decision=FAIL`, `quality_score=40.0`, `review_count=1` |
| Real CPU inference verification | `ai-model/scripts/verify_real_inference.py`, output in `ai-model/reports/real_inference_verification.json` | YOLO `.pt`/`.onnx` loaded and ran (`0` detections); WideResNet feature `[784,384]` float32; all 8 approved PatchCore banks checksum-matched and ran, 16 valid PNG heatmaps |
| Live DB schema check | SQLAlchemy/psycopg query of `information_schema.tables` for `public` schema on dev and test DBs | **31 application tables** plus `alembic_version` (`32` public schema tables total); Alembic head `0006_video_inspection_tables` |
| Live model health inspection | Isolation test against test DB via `inspect_model_health` | `overall_status="partial"`, `yolo_defect_ready=false`, `patchcore_ready=true`, `8` approved PatchCore, `approved_yolo_models=[]` |
| Live profile readiness inspection | Isolation test against test DB via `inspect_model_profiles` | `electronic_pcbs=LIMITED` (4 models), `plastic_products=PROXY_ONLY` (4 models), other 4 families `INSUFFICIENT_REFERENCE_DATA`; no family `READY` |

The single warning in the backend suite is a non-failing `anyio` alias deprecation emitted by Starlette `TestClient`; no assertion failed or skipped. The governance test verifies 8 approved PatchCore manifests, no approved defect YOLO manifest, `patchcore_ready=true`, `yolo_defect_ready=false`, no `READY` family, and parity between readiness and sync counts.

---

## 2. What Each Suite Covers

- **Backend unit and PostgreSQL integration**: config validation/secrets redaction, PostgreSQL-only connections, UUID models and migrations (`0001`–`0006`), products/reference uploads, batches, async `202` inspection workflow, quality scoring, human review immutability, feedback queue, root cause/predictive sufficiency gates, analytics, ReportLab PDF reports, local signed storage security, rate limits, auth (`demo` and `jwt`), RBAC, factory isolation, admin/audit/config APIs, model/dataset registry APIs, readiness endpoints, and approval-complete registry checks.
- **`ai-model` tests**: product profiles/taxonomy/registry, manifest SHA-256 and isolation, patchcore/YOLO validators, dataset split preparation limits, mask-to-bbox conversion, ONNX decoding, PatchCore coreset/calibration/evaluation.
- **Dataset evidence**: `ai-model/manifests/dataset_inventory.json` records `13,361` downloaded raw images, `7,556` prepared PatchCore images (VisA `5,016` across 5 profiles; BTAD `2,540` across 3 profiles), `926` derived VisA YOLO images (`839` train / `34` val / `53` test; `818` / `46` / `68` boxes), and blocked Plastic Shampoo Bottle (`0` images). Details are in [`DATASET_PROVENANCE.md`](DATASET_PROVENANCE.md).
- **Real CPU artifacts**: `yolo26s.pt` `20,422,725` bytes; `yolo26s.onnx` `38,233,251` bytes; `wideresnet50_2_layer23.onnx` `225,464` bytes + companion `99,371,008` bytes; 8 approved PatchCore NPZ banks `710,488`–`713,879` bytes. Exact checksums, thresholds, and held-out metrics are in [`ML_MODEL_DOCUMENTATION.md`](ML_MODEL_DOCUMENTATION.md).

---

## 3. Real vs Synthetic Boundaries

- Real: locally verified VisA and BTAD archives, prepared splits, approved PatchCore memory banks, and CPU ONNX inference observations.
- Synthetic / test doubles: `run_public_demo_e2e.py` clearly labels its sample as `sample_origin="synthetic_demo_fixture"` and `is_real_dataset=false`. It tests backend workflow with test doubles and does not report real ML detection metrics.
- Not executed / not verified:
  - `frontend/` tests, TypeScript/Vite build, or live browser E2E. `frontend/` source is present in the repository (React/Vite/TS, API client, Vitest files), but this session did not run it and did not modify frontend source. Its README status is stale and unverified.
  - Live Supabase storage or auth. Supabase remains deferred/disabled; local filesystem storage is active.
  - Custom YOLO fine-tuning or defect-specific YOLO evaluation. Only COCO-pretrained YOLO runtime was checked.
  - GPU training. No GPU/CUDA training was run.
  - Plastic Shampoo Bottle dataset preparation. Archive is Cloudflare-gated and not downloaded.

---

## 4. Evidence Files

- `ai-model/manifests/patchcore-*-top-down__v1.0.0.json` (8 approved manifests)
- `ai-model/reports/real_inference_verification.json`
- `ai-model/manifests/dataset_inventory.json`, `dataset_inventory_visa.json`, `dataset_inventory_btad.json`
- `ai-model/configs/public_datasets_registry.yaml`
- `backend/openapi.json`
- `backend/tests/integration/test_governance_and_api_completeness.py`

---

## 5. Documentation Traceability

| Field | Value |
| :--- | :--- |
| **Status** | Backend and `ai-model` test suites pass; real CPU runtime verified; several integration surfaces remain unverified. |
| **Location** | `backend/tests/`, `ai-model/tests/`, `ai-model/scripts/verify_real_inference.py`, `backend/scripts/run_public_demo_e2e.py`. |
| **Verification** | Commands and observed results listed in Section 1. |
| **Evidence** | Test outputs above; `ai-model/reports/real_inference_verification.json`; `backend/openapi.json`. |
| **Issues** | No defect-specific YOLO; no `READY` family; weak metrics on some PatchCore profiles; frontend/live Supabase untested; harmless TestClient warning. |
| **Dependencies** | PostgreSQL `16.16` test database; Python `3.11.9`; `ai-model/.venv`; approved datasets on disk. |
| **Real vs Mock** | Real backend/DB tests and real CPU artifact checks are separated from synthetic demo fixtures/test doubles and mocked integration paths. |
