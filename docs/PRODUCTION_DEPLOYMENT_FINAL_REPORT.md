# Production Deployment Report (Inspectra)

> **Status**: `DEPLOYMENT PARTIALLY COMPLETE — BLOCKERS REMAIN`
> **Repository**: `ShoaibPathan05/AI-Manufacturing-Inspection`
> **Deployment Branch**: `backend/integration` (pushed at commit `8c885d9`; `main` untouched)

---

## 1. Summary & Current Blocker

All repository source changes, production Docker/Linux ML configurations, Render Blueprint, Vercel SPA configuration, and full frontend–backend integration updates have been committed and pushed to `origin/backend/integration`.

Live cloud provisioning on Render and Vercel **stopped cleanly before creating or modifying cloud resources** because the newly rotated credentials required by Section 2 were not found in Windows environment storage:
- `RENDER_API_KEY`: **Not set** across `Process`, `User`, or `Machine` environment scopes.
- `VERCEL_TOKEN`: **Not set** across `Process`, `User`, or `Machine` environment scopes.
- No `~/.render`, `~/.vercel`, or `%APPDATA%\com.vercel.cli` credential caches were present, and the previously pasted chat tokens were intentionally not reused per security rules.

---

## 2. Deployment Endpoints & Health Status

1. **Live Vercel URL**: Not deployed (blocked on missing rotated `VERCEL_TOKEN` in Windows User environment variables and live Render backend URL).
2. **Live Render Backend URL**: Not deployed (blocked on missing rotated `RENDER_API_KEY` in Windows User environment variables).
3. **API Health-Check Result**: Not run remotely (service not provisioned yet). Local FastAPI + PostgreSQL + Vite E2E health and `/api/v1/videos` checks passed previously.
4. **Database Status & Expiry Warning**:
   - Render Free PostgreSQL: Not yet created (`render.yaml` configures `plan: free`, `databaseName: manufacturing_inspection`, `user: inspectra_user`, `region: oregon`).
   - **Expiration Warning**: Render Free PostgreSQL (`256 MB` RAM, `1 GB` disk) is **strictly temporary for testing** and automatically **expires 30 days after creation**, entering a 14-day grace period before permanent deletion unless upgraded to a paid Postgres plan.
5. **Persistent Disk Verification**: Configured in [render.yaml](file:///c:/Users/Shoaib%20Pathan/.gemini/antigravity/scratch/AI-Manufacturing-Inspection/render.yaml) (`name: inspectra-persistent-data`, `mountPath: /var/data`, `sizeGB: 5`) and initialized by [backend/start.sh](file:///c:/Users/Shoaib%20Pathan/.gemini/antigravity/scratch/AI-Manufacturing-Inspection/backend/start.sh) for `storage/` (`inspection-videos`, `inspection-images`, `reference-images`, `inspection-evidence`, `inspection-reports`), `tmp/`, and `ai-model/` (`weights`, `patchcore_artifacts`, `manifests`). Remote read/write and restart persistence tests are pending provisioning.
6. **ML Artifact Verification**: Local artifacts verified on disk (`yolo26s.onnx` `36.46 MB`, `wideresnet50_2_layer23.onnx` `0.22 MB` + `.onnx.data` `94.77 MB`, `8 × memory_bank.npz` `0.68 MB` each); excluded from Git and ready for authenticated SHA-256 transfer via `POST /api/v1/admin/ml-artifacts` once Render is live.
7. **YOLO & PatchCore Inference Verification**: Pending live Render container execution (verified locally with `15/15` `ai-model` pytest passing).
8. **Video Inspection Verification**: Pending live Render execution (verified locally with `conveyor-background.mp4` upload `201` -> start `202` -> completed `21` frames -> crop image + `5756`-byte `%PDF` report).
9. **Frontend / Backend Integration Verification**: Verified locally; remote Vercel <-> Render verification pending provisioning.

---

## 3. Verified Local Test Results

- **Backend (`cd backend; pytest -q`)**: `76 passed, 1 warning in 39.28s`
- **AI Model (`cd ai-model; pytest -q`)**: `15 passed in 14.94s`
- **Frontend (`cd frontend; npm test`)**: `7 passed (7)` test files, `44 passed (44)` tests (`10.49s`)
- **Frontend Production Build (`cd frontend; npm run build`)**: `tsc -b && vite build` passed in `7.83s` (`0` errors)
- **Git Push**: `origin/backend/integration` updated (`3fbfe6b..8c885d9`) with zero `.env`, zero credentials, and zero `.onnx`/`.pt`/`.npz` binaries.

---

## 4. Deployment Configuration (Non-Secret Names Only)

### Render Web Service ([render.yaml](file:///c:/Users/Shoaib%20Pathan/.gemini/antigravity/scratch/AI-Manufacturing-Inspection/render.yaml), [Dockerfile](file:///c:/Users/Shoaib%20Pathan/.gemini/antigravity/scratch/AI-Manufacturing-Inspection/Dockerfile))
- Runtime: `docker`, Plan: `standard` (`2 GB` RAM, `1 CPU`), Region: `oregon`, Branch: `backend/integration`, Health Check: `/health`
- Persistent Disk: `5 GB` mounted at `/var/data`
- Environment Variables: `APP_ENV`, `LOG_LEVEL`, `AUTH_MODE`, `STORAGE_BACKEND`, `LOCAL_STORAGE_DIR`, `RENDER_DISK_PATH`, `AI_MODEL_ROOT`, `YOLO_MODEL_PATH`, `PATCHCORE_ARTIFACTS_DIR`, `MODEL_DEVICE`, `SECRET_KEY`, `DATABASE_URL`, `CORS_ORIGINS` (plus temporary `ML_ARTIFACT_SYNC_TOKEN` during artifact transfer, removed afterward)

### Vercel Frontend ([frontend/vercel.json](file:///c:/Users/Shoaib%20Pathan/.gemini/antigravity/scratch/AI-Manufacturing-Inspection/frontend/vercel.json))
- Root Directory: `frontend`, Framework: `vite`, Build Command: `npm run build`, Output Directory: `dist`, SPA Rewrite: `/(.*) -> /index.html`
- Environment Variables: `VITE_API_BASE_URL` (live Render HTTPS URL), `VITE_DEMO_AUTH` (`false` in production)

---

## 5. Estimated Monthly Infrastructure Costs & Limitations

| Resource | Tier | Estimated Cost | Notes |
| :--- | :--- | :--- | :--- |
| Render Web Service | `Standard` (2 GB RAM, 1 CPU) | \$25.00 / mo | Single `uvicorn` worker to keep ONNX/OpenCV inside 2 GB RAM; long videos share worker CPU |
| Render Persistent Disk | `5 GB` at `/var/data` | \$1.25 / mo | \$0.25/GB/month |
| Render PostgreSQL | `Free` (256 MB RAM, 1 GB disk) | \$0.00 / mo | **Temporary only — expires after 30 days**; upgrade to paid Postgres before expiry |
| Vercel Frontend | `Hobby` | \$0.00 / mo | Static Vite SPA build |
| **Total** | | **\$26.25 / mo** | Requires Render payment method enabled |

---

## 6. Required Resolution Steps

1. Set the newly rotated `RENDER_API_KEY` and `VERCEL_TOKEN` in **Windows User environment variables**:
   ```powershell
   [System.Environment]::SetEnvironmentVariable('RENDER_API_KEY', '<new-render-key>', 'User')
   [System.Environment]::SetEnvironmentVariable('VERCEL_TOKEN', '<new-vercel-token>', 'User')
   ```
2. Ensure Render `My Workspace` has a valid billing method on file for the `Standard` (`2 GB`) Web Service + `5 GB` Persistent Disk and confirm Render's GitHub App has access to `ShoaibPathan05/AI-Manufacturing-Inspection`.
3. Re-run deployment to provision Render Postgres + Web Service + disk, transfer ML weights over `POST /api/v1/admin/ml-artifacts` (then remove `ML_ARTIFACT_SYNC_TOKEN`), deploy Vercel `frontend/`, wire `CORS_ORIGINS` & `VITE_API_BASE_URL`, and execute live smoke + persistence tests.
