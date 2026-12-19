# DEMO_GUIDE.md — Local-First CPU Demo Runbook

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)
> **Status**: `VERIFIED_LOCAL_BACKEND_AND_CPU_INFERENCE`; live browser/frontend E2E and live Supabase are **not verified**.
> **Last Updated**: 2026-12-19

---

## 1. What This Demo Proves

- Local FastAPI backend with PostgreSQL `16.16`, migrations `0001`–`0006`, RBAC/JWT + demo auth, model/dataset/admin APIs, async inspection workflow, quality rules, review audit, analytics, and ReportLab PDF reports.
- Local CPU ONNX Runtime inference with real checksums:
  - Pretrained `yolo26s` COCO-80 detector runs but is **not** a defect model and produced `0` detections on the checked sample.
  - WideResNet50-2 ONNX feature extractor runs on CPU.
  - 8 approved PatchCore banks produce anomaly scores, normalized boxes, masks, and PNG heatmaps.
- Honest readiness output: no family is `READY`; no approved defect YOLO model; Plastic Shampoo Bottle dataset blocked.

What the demo **does not** prove: live browser UI flow, frontend tests/build, live Supabase, calibrated `mm²`, or production defect accuracy.

---

## 2. Prerequisites

Follow [`LOCAL_SETUP_GUIDE.md`](LOCAL_SETUP_GUIDE.md), with PostgreSQL running and `backend/.env` configured locally (never commit or print secrets). From `backend/`:

```powershell
cd backend
alembic current
# Expected: 0006_video_inspection_tables (head)
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Apply migrations/seed first if needed (per local setup guide): `alembic upgrade head`, `python -m app.db.seed`.

---

## 3. Quick API Walkthrough

Use another terminal (default `AUTH_MODE=demo` requires no token; `POST /auth/register`, `/auth/login`, `/auth/logout` return `404` in demo mode; `/auth/me`, `/auth/roles`, `/auth/token` remain available):

```powershell
curl.exe http://127.0.0.1:8000/health
curl.exe http://127.0.0.1:8000/api/v1/product-families
curl.exe http://127.0.0.1:8000/api/v1/models/health
curl.exe http://127.0.0.1:8000/api/v1/models/readiness
curl.exe http://127.0.0.1:8000/api/v1/models/profiles/status
curl.exe http://127.0.0.1:8000/api/v1/datasets
curl.exe http://127.0.0.1:8000/api/v1/datasets/provenance
```

Expected current truth:

- `/models/health`: `overall_status="partial"`, `patchcore_ready=true` with 8 approved PatchCore manifests, `yolo_defect_ready=false`, no approved YOLO defect manifest.
- `/models/readiness`: `electronic_pcbs=LIMITED`, `plastic_products=PROXY_ONLY`, remaining 4 families `INSUFFICIENT_REFERENCE_DATA`; **no `READY` family**.
- `/datasets`: VisA and BTAD locally verified; Plastic Shampoo Bottle blocked/not present.
- OpenAPI docs: `http://127.0.0.1:8000/docs`; snapshot `backend/openapi.json` (`53` paths, `167` schemas).

For multipart inspection flow, see [`API_DOCUMENTATION.md`](API_DOCUMENTATION.md) and `/docs`. `POST /api/v1/inspections` returns `202` queued; poll `GET /api/v1/inspections/{id}`. Final decisions are backend-owned (`PASS`/`FAIL`/`MANUAL_REVIEW`); unknown anomaly, missing model output, or disagreement yields `MANUAL_REVIEW`; `affected_area_mm2=null` without calibration.

---

## 4. Reproducible Backend 12-Step Demo (Synthetic Fixtures)

From `backend/`, using the isolated test DB (never the dev DB) and local backend modules:

```powershell
$env:APP_ENV = "test"
$env:PYTHONPATH = "."
python scripts/run_public_demo_e2e.py
```

Verified observed result (exit code `0`):

- `product_families_count=6`
- `selected_family=electronic_pcbs`
- `sample_origin=synthetic_demo_fixture`
- `is_real_dataset=false`
- `decision=FAIL`
- `quality_score=40.0`
- `yolo_evidence_bytes=14601`
- `patchcore_heatmap_bytes=187`
- `pdf_bytes=17407`
- `review_count=1`

**Important**: This runner uses explicitly labeled synthetic demo fixtures and test doubles. It validates backend orchestration, evidence persistence, review audit, and PDF export. Do **not** present it as real model prediction accuracy.

---

## 5. Real CPU Model Inference Evidence

The separate real-data verification script reads actual local artifacts and real VisA/BTAD images and writes `ai-model/reports/real_inference_verification.json` (`real_data_only: true`):

```powershell
ai-model\.venv\Scripts\python.exe ai-model\scripts\verify_real_inference.py
```

Verified observations (single sample per model; not the held-out test metrics):

- YOLO26s `.pt` and `.onnx`: loaded, ran on `visa_pcb1/top_down/test/good/0854.JPG`, `0` detections at confidence `0.25`, parity `both_empty=true`. It is a COCO-80 general detector, not a defect model.
- WideResNet50-2 layer2+3 ONNX: float32 `[784, 384]` feature, L2 norm `1.0`.
- All 8 approved PatchCore banks matched manifest checksums and produced scores, boxes/masks where anomalous, and valid PNG heatmaps on real good and defect samples. Some good samples were flagged and two sampled defects were missed (`visa_pcb2`, `visa_pcb4`); treat as runtime smoke evidence only.

Full per-profile details and untouched-test metrics: [`ML_MODEL_DOCUMENTATION.md`](ML_MODEL_DOCUMENTATION.md).

---

## 6. Verification Commands (Optional)

```powershell
# Backend full suite (test PostgreSQL only)
cd backend
python -m pytest -q -rs -p no:cacheprovider

# ai-model unit/pipeline suite
$env:PYTHONPATH = "ai-model/src"
ai-model\.venv\Scripts\python.exe -m pytest -q -rs -p no:cacheprovider ai-model/tests
```

Known verified results: backend `76 passed, 1 warning in 123.56s`; `ai-model` `15 passed in 48.46s`. See [`TEST_REPORT.md`](TEST_REPORT.md).

---

## 7. Demo Guardrails / What Not to Claim

- Do not show a browser walkthrough as verified unless Developer 2 or the presenter actually runs it. `frontend/` source is present, but live browser E2E and frontend tests were not executed in this verification session; `frontend/README.md` is stale and `TEAM_APPROVAL_DEV2.md` remains pending.
- Do not say any product family is `READY`; report `LIMITED` / `PROXY_ONLY` / `INSUFFICIENT_REFERENCE_DATA` exactly.
- Do not present COCO detections or synthetic demo `FAIL` output as a trained defect model result.
- Do not claim `mm²`, live Supabase, Plastic Shampoo Bottle data, GPU training, or automated retraining.
- Keep secrets in local `backend/.env`; never display `.env` or commit it.

---

## 8. Documentation Traceability

| Field | Value |
| :--- | :--- |
| **Status** | Local API/backend demo and real CPU inference smoke verified; frontend live demo unverified. |
| **Location** | `backend/scripts/run_public_demo_e2e.py`, `ai-model/scripts/verify_real_inference.py`, `docs/LOCAL_SETUP_GUIDE.md`. |
| **Verification** | Demo exit `0`; backend `76 passed`; ai-model `15 passed`; real inference report present. |
| **Evidence** | Demo output above; `TEST_REPORT.md`; `real_inference_verification.json`; 8 manifests. |
| **Issues** | Synthetic fixtures/test doubles; no READY family; no defect YOLO; frontend live E2E and live Supabase not run. |
| **Dependencies** | Local PostgreSQL, configured `backend/.env`, local Python/ai-model virtualenv. |
| **Real vs Mock** | Sections 4 and 5 are kept separate: demo uses synthetic fixtures/test doubles; verification JSON uses real artifacts and datasets. |
