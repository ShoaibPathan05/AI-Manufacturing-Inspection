# AI/ML + Multi-Product + Supabase Integration Status

> **Owner**: Developer 1 — Shoaib Pathan  
> **Two-Developer Team**: Dev 1 (`Shoaib Pathan` — Backend & AI/ML Integration Lead) · Dev 2 (`Frontend Developer`)  
> **Last Updated**: 2026-12-19  
> **Summary**: Local backend/database and real CPU model runtime checks pass. Dataset preparation is verified for VisA and BTAD; Plastic Shampoo Bottle is Cloudflare-gated. No defect-specific YOLO checkpoint exists, no family is `READY`, live Supabase is deferred, and live browser/frontend E2E remains unverified. No percentage completion is claimed.

---

## 1. Verified Status

- Backend suite: **`76 passed, 1 warning in 123.56s`** (`0` failed, `0` skipped) against isolated PostgreSQL `16.16`.
- `ai-model` suite: **`15 passed in 48.46s`**.
- Live schema: Alembic head `0006_video_inspection_tables`; **31 application tables** plus `alembic_version` (`32` public tables total).
- OpenAPI: `53` paths, `167` schemas, `298,665` bytes.
- Approved artifacts: `8` PatchCore profile banks; pretrained COCO `yolo26s.pt`/`.onnx` (not a defect model); `WideResNet50-2` layer2+3 ONNX extractor.
- Datasets: VisA (`CC BY 4.0`) and BTAD (`CC BY-SA 4.0`) verified (`13,361` raw images, `7,556` prepared PatchCore images, `926` derived VisA YOLO images); Plastic Shampoo Bottle blocked (`0` images).
- Readiness: `electronic_pcbs=LIMITED`, `plastic_products=PROXY_ONLY`, other 4 families `INSUFFICIENT_REFERENCE_DATA`; no `READY` family.
- Demo: 12-step `run_public_demo_e2e.py` exit `0`, explicitly labeled synthetic fixture/test doubles (`is_real_dataset=false`).
- Not verified: live browser/frontend E2E, frontend tests/build, live Supabase, defect-specific YOLO training, GPU training, calibrated `mm²`.

---

## 2. 17-Phase Tracker

Allowed statuses: `NOT_STARTED`, `IN_PROGRESS`, `IMPLEMENTED`, `TESTED_WITH_MOCKS`, `VERIFIED_LOCAL`, `BLOCKED`, `DEFERRED`.

| Phase / Task ID | Description | Status | Evidence / Remaining Boundary |
| :--- | :--- | :--- | :--- |
| `Phase 1` (`AI-01`) | Hardware, Python deps, DB, repo audit | `VERIFIED_LOCAL` | Python `3.11.9`, PostgreSQL `16.16`, CPU ONNX Runtime `1.22.1` runtime verified; no CUDA GPU required for local inference |
| `Phase 2` (`AI-02`) | Audit adapters & storage | `VERIFIED_LOCAL` | App adapters, upload validator, local signed storage verified |
| `Phase 3` (`AI-03`) | Multi-product profiles, taxonomy, rollback registry | `VERIFIED_LOCAL` | 6 families, taxonomy, manifest checksum/isolation tests pass |
| `Phase 4` (`AI-04`) | Approved public dataset acquisition | `IN_PROGRESS` | VisA and BTAD complete/verified; Plastic Shampoo Bottle `BLOCKED_CLOUDFLARE_GATED_DOWNLOAD` |
| `Phase 5` (`AI-05`) | Approved splits, mask-to-bbox, leakage QA | `VERIFIED_LOCAL` | `7,556` PatchCore + `926` YOLO images prepared; validators pass; BTAD YOLO skipped (no class labels) |
| `Phase 6` (`AI-06`) | `YOLO26s` checkpoint, config, trainer & ONNX decoder | `VERIFIED_LOCAL` | Pretrained `yolo26s.pt`/`.onnx` checksums and CPU load/run verified; it is COCO-80, not a defect detector |
| `Phase 7` (`AI-07`) | Train/validate defect-specific YOLO checkpoint | `BLOCKED` | No defect-specific checkpoint exists; custom YOLO fine-tuning was not performed |
| `Phase 8` (`AI-08`) | `WideResNet50-2` ONNX exporter & PatchCore calibration/eval | `VERIFIED_LOCAL` | ONNX feature extraction `[784,384]` float32 and validation-only calibration verified |
| `Phase 9` (`AI-09`) | Build/approve PatchCore banks | `IMPLEMENTED` | 8 approved banks built with bounded CPU settings and verified on real samples; weak recall/FPR on several banks; no family `READY` |
| `Phase 10` (`AI-10`) | Threshold calibration & evaluation report | `IMPLEMENTED` | Validation-calibrated thresholds and untouched-test metrics recorded in approved manifests and `docs/ML_MODEL_DOCUMENTATION.md` |
| `Phase 11` (`AI-11`) | Backend registry bridge, evidence & overrides | `IMPLEMENTED` | Registry bridge and orchestrator tested; real approved PatchCore resolution verified in isolated test DB; no public READY-profile promotion |
| `Phase 12` (`AI-12`) | 4-bucket storage & metadata | `IMPLEMENTED` | Local signed storage verified; Supabase 4-bucket adapter tested with mocks only; live cloud `DEFERRED` |
| `Phase 13` (`AI-13`) | Inspection evidence/report storage routing | `VERIFIED_LOCAL` | Local evidence and report storage/retrieval verified |
| `Phase 14` (`AI-14`) | Real-model + live-Supabase + demo QA | `IN_PROGRESS` | Backend suite, `ai-model` suite, real CPU smoke report, and synthetic demo verified; live Supabase and frontend E2E unverified |
| `Phase 15` (`AI-15`) | Frontend contract, OpenAPI & docs | `VERIFIED_LOCAL` | OpenAPI `53` paths / `167` schemas, current API/frontend docs; Dev 2 formal sign-off remains `PENDING_APPROVAL` |
| `Phase 16` (`AI-16`) | Full cross-module live acceptance | `BLOCKED` | Frontend source exists but live browser E2E/build/tests were not run; no `READY` family; no defect YOLO |
| `Phase 17` (`AI-17`) | Documentation, risk log, handover | `VERIFIED_LOCAL` | Required docs and trackers updated with actual observed evidence and limitations |

---

## 3. Documentation Traceability

| Field | Value |
| :--- | :--- |
| **Status** | Local AI/ML runtime and datasets verified to the stated limits; external/cloud/frontend items remain |
| **Location** | `ai-model/`, `backend/app/integrations/ai_model/`, `docs/ML_MODEL_DOCUMENTATION.md`, `docs/DATASET_PROVENANCE.md` |
| **Verification** | `ai-model` `15 passed in 48.46s`; backend `76 passed, 1 warning in 123.56s`; real CPU inference report; 8 approved manifests |
| **Evidence** | `ai-model/reports/real_inference_verification.json`, `ai-model/manifests/patchcore-*.json`, `dataset_inventory.json` |
| **Issues** | No defect YOLO; no READY family; weak metrics on several banks; shampoo blocked; live Supabase/frontend E2E unverified |
| **Dependencies** | Approved CPU artifacts/datasets on disk; optional approved defect data/training; manual shampoo download; Dev 2 browser verification |
| **Real vs Mock** | Real CPU/dataset artifacts separated from synthetic demo fixtures/metrics, test doubles, and mocked Supabase routing |
