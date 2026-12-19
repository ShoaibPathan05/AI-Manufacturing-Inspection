# LOCAL_SETUP_GUIDE.md — Reproducible Local-First Setup

> **Status**: Verified locally on Windows (PowerShell) with Python `3.11.9`, PostgreSQL `16.16`, CPU-only inference.
> **Supabase**: Not required and not activated. All commands below run 100% locally.
> **Secrets**: Never commit `.env` files. Use `backend/.env.example` as the template and replace placeholders locally.

---

## 1. Prerequisites

| Component | Verified Version | Notes |
| :--- | :--- | :--- |
| Python | `3.11.9` | Backend + AI scripts; `ai-model/.venv` uses same interpreter version |
| PostgreSQL | `16.16` | Local service `127.0.0.1:5432`; databases `manufacturing_inspection` (dev) and `manufacturing_inspection_test` (test) |
| Git | Any recent | Do not commit `.env`, weights, raw datasets, or generated artifacts |
| OS | Windows (PowerShell) | Linux equivalents work with `source`/`python` paths |

Python packages used in the verified local environment:

- Backend: `backend/requirements.txt` (`fastapi==0.135.1`, `uvicorn==0.41.0`, `pydantic==2.11.7`, `SQLAlchemy==2.0.41`, `alembic==1.19.1`, `psycopg2-binary==2.9.12`, `Pillow==11.3.0`, `opencv-python==4.12.0.88`, `numpy==2.2.6`, `pandas==2.3.3`, `scikit-learn==1.9.0`, `ReportLab==4.4.4`, `PyJWT==2.13.0`, `cryptography==50.0.0`, `pytest==9.1.1`, `httpx==0.28.1`, `python-dotenv==1.1.1`, `python-multipart==0.0.36`, `pydantic-settings==2.10.1`).
- Real local model runtime (available in system Python and `ai-model/.venv`): `onnxruntime==1.22.1`, `ultralytics==8.4.247`, `torch` CPU, `torchvision` CPU, `onnx==1.24.0`, `PyYAML==6.0.2`, `scipy==1.17.1`.

---

## 2. Database Setup (PostgreSQL)

1. Start local PostgreSQL 16 service.
2. Create databases `manufacturing_inspection` and `manufacturing_inspection_test` (once).
3. Copy `backend/.env.example` to `backend/.env` and set real local values:
   - `DATABASE_URL=postgresql+psycopg2://<user>:<password>@127.0.0.1:5432/manufacturing_inspection`
   - `TEST_DATABASE_URL=postgresql+psycopg2://<user>:<password>@127.0.0.1:5432/manufacturing_inspection_test`
   - `SECRET_KEY=<random local string, >= 32 chars>`
   - `AUTH_MODE=demo` (default hackathon demo mode; `jwt` activates real register/login/logout)
   - `STORAGE_BACKEND=local`, `LOCAL_STORAGE_DIR=./storage`
   - `AI_MODEL_ROOT=../ai-model`
4. Apply migrations and seed dev/demo reference data:

```powershell
cd backend
python -m pip install -r requirements.txt
alembic upgrade head
alembic current
python -m app.db.seed
```

Verified state: Alembic head `0006_video_inspection_tables`, **`31` application tables plus `alembic_version` (`32` public-schema tables total)**, 1 factory, 2 seeded demo users, 4 products (dev DB only; test DB is isolated).

---

## 3. AI / ML Environment Setup

### 3.1 Light inference + training environment (`ai-model/.venv`)

```powershell
cd ai-model
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
.\.venv\Scripts\python.exe -m pip install ultralytics==8.4.247 onnx==1.24.0 pytest
```

Notes:
- `requirements.txt` pins compatible CPU inference dependencies (`onnxruntime==1.22.1`, `numpy==2.2.6`, `scikit-learn==1.9.0`, `scipy==1.17.1`).
- Do not install `requirements-train.txt` directly over the backend virtualenv; keep PyTorch/Ultralytics isolated.
- Backend uses `AI_MODEL_ROOT=../ai-model` and imports `ai_model` from `ai-model/src` via `registry_bridge.py`.

### 3.2 Verified local model artifacts

| Artifact | Path | Size (bytes) | SHA-256 |
| :--- | :--- | ---: | :--- |
| Pretrained YOLO26s `.pt` (COCO 80 classes, general object detection only) | `ai-model/weights/pretrained/yolo26s.pt` | `20,422,725` | `646f8bc3fe0a656803d95c294f7852321748cb29d13466a1af8862e2db384a1b` |
| Pretrained YOLO26s ONNX export (parity verified) | `ai-model/weights/pretrained/yolo26s.onnx` | `38,233,251` | `2143e3c6f9fabe263ab80d165d9eafcd77393f1650769213561b96f4cc3ea92e` |
| WideResNet50-2 layer2+3 ONNX feature extractor | `ai-model/patchcore_artifacts/backbones/wideresnet50_2_layer23.onnx` (+ `.onnx.data`) | `225,464` (+ `99,371,008`) | `be55b5020b5d382dfed17b4804e0dfa1b25e273f84293dabee1a2c5f1ab2c6dc` |

`YOLO_MODEL_PATH=../ai-model/weights/best.pt` is **absent** by design (no defect-specific fine-tuned detector exists; custom YOLO fine-tuning is out of scope).

### 3.3 Prepare approved datasets

Raw archives live under `ai-model/datasets/raw/` (gitignored, never overwritten):

| Dataset | Archive | Bytes | Integrity |
| :--- | :--- | ---: | :--- |
| VisA (CC BY 4.0) | `VisA_20220922.tar` | `1,929,840,640` | `tar -tf` exit `0` (12,122 entries); SHA-256 `2eb8690c803ab37de0324772964100169ec8ba1fa3f7e94291c9ca673f40f362` |
| BTAD (CC BY-SA 4.0) | `btad.zip` | `1,229,193,337` | `tar -tf` exit `0` (2,856 entries); SHA-256 `461c9387e515bfed41ecaae07c50cf6b10def647b36c9e31d239ab2736b10d2a` |
| Plastic Shampoo Bottle (CC BY 4.0, Mendeley `10.17632/kthmmbsh8t.1`) | `plastic_shampoo_bottle.rar` | not downloaded | Blocked: Mendeley/Cloudflare browser gate; expected SHA-256 `530f60bbc145c839b143542ec3793024792393067c87879d52e8f9c769f18506` |

Preparation commands (safe extraction, leak-free splits, PatchCore product/view directories, VisA PCB-derived YOLO split):

```powershell
$env:PYTHONPATH = "ai-model/src"
ai-model\.venv\Scripts\python.exe ai-model\scripts\prepare_approved_datasets.py --dataset visa --inventory-out ai-model\manifests\dataset_inventory_visa.json
ai-model\.venv\Scripts\python.exe ai-model\scripts\prepare_approved_datasets.py --dataset btad --inventory-out ai-model\manifests\dataset_inventory_btad.json
```

Do not fine-tune YOLO. Build, calibrate, and approve PatchCore normal-reference memory banks only from verified `train/good` images:

```powershell
$env:PYTHONPATH = "ai-model/src"
ai-model\.venv\Scripts\python.exe ai-model\scripts\build_approved_patchcore_banks.py --profiles visa_pcb1,visa_pcb2,visa_pcb3,visa_pcb4,visa_capsules,btad_01,btad_02,btad_03 --model-version v1.0.0 --max-train-images 60 --coreset-samples 512
```

Each approved manifest records real validation-calibrated threshold and untouched-test metrics under `ai-model/manifests/`; memory banks are stored under `ai-model/patchcore_artifacts/<profile>/memory_bank.npz`. Profiles without verified banks are never marked READY.

---

## 4. Run Backend Locally

```powershell
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Verify:

```powershell
curl.exe http://127.0.0.1:8000/health
```

- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`
- OpenAPI JSON: `http://127.0.0.1:8000/openapi.json` and exported `backend/openapi.json`
- Default `AUTH_MODE=demo`: `POST /api/v1/auth/register`, `/auth/login`, `/auth/logout` return `404`; demo context resolves seeded factory/user via `/auth/me`.
- `AUTH_MODE=jwt`: register/login/logout work; admin endpoints require admin role; cross-factory access is blocked.

---

## 5. Run Tests

```powershell
# Backend unit + PostgreSQL integration (test DB only; conftest loads TEST_DATABASE_URL)
cd backend
python -m pytest -q

# AI model unit & pipeline tests
cd ..\ai-model
.\.venv\Scripts\python.exe -m pytest -q
```

Test DB safety: `backend/tests/conftest.py` loads only non-secret `DATABASE_URL`/`TEST_DATABASE_URL` defaults from `backend/.env`; explicit process env wins. Never reset/drop the dev database.

---

## 6. Run the Local Demo

```powershell
cd backend
$env:APP_ENV = "test"
$env:PYTHONPATH = "."
python scripts/run_public_demo_e2e.py
```

This 12-step TestClient demo runs against `manufacturing_inspection_test` (cleans up its own factory rows) and labels synthetic fixtures and model test doubles explicitly as non-real. Verified observed output includes `product_families_count=6`, `selected_family=electronic_pcbs`, `sample_origin=synthetic_demo_fixture`, `is_real_dataset=false`, `decision=FAIL`, `quality_score=40.0`, `yolo_evidence_bytes=14601`, `patchcore_heatmap_bytes=187`, `pdf_bytes=17407`, `review_count=1`. Real approved-model inference evidence is produced separately by `ai-model/scripts/verify_real_inference.py` and recorded in [`TEST_REPORT.md`](TEST_REPORT.md).

---

## 7. Required Environment Variables (Non-Secret Summary)

| Variable | Purpose | Local Value |
| :--- | :--- | :--- |
| `APP_ENV` | Runtime mode | `development` / `test` |
| `DATABASE_URL` / `TEST_DATABASE_URL` | PostgreSQL connections | Local absolute/relative Postgres URLs in `backend/.env` only |
| `SECRET_KEY` | JWT signing | Local random string in `backend/.env` only |
| `AUTH_MODE` | `demo` or `jwt` | `demo` default; `jwt` verified |
| `STORAGE_BACKEND` / `LOCAL_STORAGE_DIR` | Media storage | `local`, `./storage` |
| `AI_MODEL_ROOT` | AI artifacts root | `../ai-model` |
| `YOLO_MODEL_PATH` | Configured defect detector (absent) | `../ai-model/weights/best.pt` |
| `PATCHCORE_ARTIFACTS_DIR` | PatchCore output root | `../ai-model/patchcore_artifacts` |
| `MODEL_DEVICE` | Inference device | `cpu` |
| `CORS_ORIGINS` | Frontend origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `MAX_UPLOAD_SIZE_MB` | Image upload cap | `10` |
| `RATE_LIMIT_INSPECTIONS_PER_MINUTE` / `RATE_LIMIT_REPORTS_PER_MINUTE` | Rate limits | `30` / `10` |
| `SUPABASE_*` | Cloud storage (disabled) | Empty / unused locally |
| `DEFAULT_PASS_SCORE_MIN` / `DEFAULT_MANUAL_REVIEW_SCORE_MIN` | Default rule thresholds | `90.0` / `70.0` |

Never print `backend/.env` contents or commit it. `.env.example` shows placeholder values only.

---

## 8. Troubleshooting

- `AUTH_MODE=demo` and auth `404`: expected for new `/auth/register|login|logout`; use `/auth/me`, `/auth/token`, or switch to `AUTH_MODE=jwt`.
- `GET /api/v1/models/health` shows `not_ready` / `partial`: expected when no approved YOLO defect manifest exists; PatchCore-only readiness is honest `partial`.
- Product family `INSUFFICIENT_REFERENCE_DATA`: no approved dataset/model/profile exists for that family; do not fabricate memory banks.
- Tests skip/fail database: confirm PostgreSQL service and `TEST_DATABASE_URL`; `conftest.py` refuses non-test database names.
- ONNX feature extraction fails: verify both `wideresnet50_2_layer23.onnx` and companion `.onnx.data` exist and checksum matches; run from `ai-model/` with `PYTHONPATH=ai-model/src`.
- CPU RAM constrained: keep `max_train_images` / coreset size bounded, run models batch size `1`, never build multiple banks simultaneously on low-memory machines.
