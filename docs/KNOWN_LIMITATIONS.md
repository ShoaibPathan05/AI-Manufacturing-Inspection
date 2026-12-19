# KNOWN_LIMITATIONS.md — Honest Limitations, Blockers, and Non-Claims

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)
> **Last Updated**: 2026-12-19
> **Purpose**: Prevent overstating readiness. These limitations are active unless evidence in [`TEST_REPORT.md`](TEST_REPORT.md) or [`ML_MODEL_DOCUMENTATION.md`](ML_MODEL_DOCUMENTATION.md) shows otherwise.

---

## 1. Readiness and Decision Limitations

1. **No product family or product reference profile is publicly `READY`.** Readiness yields `electronic_pcbs=LIMITED`, `plastic_products=PROXY_ONLY`, and `INSUFFICIENT_REFERENCE_DATA` for `metal_components`, `automotive_parts`, `textile_fabric`, `bottles_packaging`.
2. **No public API workflow marks an uploaded product reference profile `READY`.** Product reference uploads do not auto-promote readiness. Backend inference integration tests use direct READY contexts or isolated test fixtures.
3. **Model availability is not accuracy certification.** `patchcore_ready=true` means approved checksum-verified banks exist on disk; it does not mean production-grade quality.
4. **Missing or conflicting model output resolves to `MANUAL_REVIEW`.** Missing model fields remain `null`; scores are never fabricated. Human review does not auto-retrain models.
5. **Physical area is uncalibrated by default.** `affected_area_mm2` is `null` unless verified camera calibration (`calibrated=true`, `mm_per_px`) is configured. Pixel area and `affected_area_ratio` remain available.

---

## 2. Known-Defect YOLO Limitations

- Only pretrained `yolo26s.pt` / `yolo26s.onnx` (COCO 80 classes, general object detector) exists. It is **not** a manufacturing defect detector.
- On the real VisA sample `0854.JPG`, both `.pt` and `.onnx` produced `0` detections at confidence `0.25`.
- No defect-specific `best.pt` or defect-specific ONNX checkpoint was trained. Custom YOLO fine-tuning was not performed and is outside scope for this work.
- COCO class names are never relabeled as defect classes. Known-defect detection remains unavailable (`yolo_defect_ready=false`, no approved YOLO manifests), so the pipeline cannot claim a trained defect-class YOLO path.

---

## 3. PatchCore Limitations

- Only 8 approved profile-isolated banks exist: VisA PCB1–4 and capsules, BTAD 01–03. They were built on CPU with `max_train_images=60` and `coreset_samples=512` patches, not full-scale production tuning.
- Test metrics are mixed and sometimes weak:
  - Recall: `visa_pcb2=0.2857`, `visa_pcb3=0.3902`, `visa_pcb1=0.4286`, `pcb4=0.66`, `btad_03=0.6667`, `btad_02=0.68`.
  - False positive rate: `btad_02=0.4`, `visa_capsules=0.7582`, `pcb3=0.1811`.
  - High overall image AUROC for some profiles does not cancel poor operating-point precision/recall.
- All `plastic_products` banks use BTAD or VisA capsules and are **`PROXY_ONLY`**. They do not validate target molded plastic products.
- PatchCore only emits `"Unknown anomaly"` for unresolved anomalies, with anomaly score/heatmap/bbox. It does not provide named defect classes.
- Single-sample real CPU observations flagged some `test/good` images and missed two sampled defect images (`visa_pcb2`, `visa_pcb4`). These are smoke observations, not aggregate metrics.
- Manifest `notes` fields still contain older draft wording ("pending validation calibration") while `status` is `approved` and validation-calibrated thresholds are recorded. Runtime gating uses status/checksum/profile isolation, not the notes string.

---

## 4. Dataset Limitations

- Plastic Shampoo Bottle (`CC BY 4.0`, Mendeley DOI `10.17632/kthmmbsh8t.1`) is **`BLOCKED_CLOUDFLARE_GATED_DOWNLOAD`**: no archive downloaded, `0` local images, no synthetic substitute. Expected SHA-256 `530f60bbc145c839b143542ec3793024792393067c87879d52e8f9c769f18506`.
- BTAD license is recorded as `CC BY-SA 4.0` per upstream README with a third-party non-commercial license discrepancy; treat as proxy/non-commercial-sharealike and do not claim unrestricted commercial use.
- VisA is `CC BY 4.0`; attribution files are kept beside prepared directories.
- BTAD skipped YOLO conversion because masks lack domain defect class labels; boxes were not invented.
- Derived VisA YOLO labels use one generic mask-derived class (`solder_defect`), not official VisA multi-class defect taxonomy. No YOLO training was run on it.
- Unapproved datasets remain `download_approved_by_user: false`; none were downloaded.

---

## 5. Frontend and Cross-Module Integration

- `frontend/` source is present in this workspace (`package.json`, React/Vite/TS source, API client, Vitest test files, `dist/`). Its README still reports a stale initialization status.
- **Live browser/frontend E2E and frontend test/build execution were not run in this session and must not be claimed as passing.** No frontend source was modified by backend work.
- `frontend/package-lock.json` has a pre-existing working-tree modification; it is untouched by this session.
- Developer 2 formal API contract sign-off (`docs/shared/TEAM_APPROVAL_DEV2.md`) remains `PENDING_APPROVAL`.
- The 12-step backend demo uses explicitly labeled synthetic fixtures and test doubles; it is not proof of real UI integration or real model accuracy.

---

## 6. Deferred / Unverified External Services

- Supabase is deferred and disabled. `STORAGE_BACKEND=local` is active and verified. Live Supabase Storage, `supabase_jwt` verification, and cloud bucket roundtrips were not tested; no credentials are present or needed.
- No live IP camera, RTSP ingestion, line/machine/camera CRUD, WebSocket updates, LLM Copilot, calibrated `mm²`, or automated retraining is implemented/verified.
- Root cause and predictive quality endpoints can honestly return `insufficient_data` when telemetry/history is sparse.

---

## 7. Minor Environment / Test Notes

- Backend test suite emits one non-failing `anyio` alias deprecation warning from Starlette `TestClient`.
- Windows long-path storage handling (`\\?\` prefix) resolved a deep `tmp_path` issue (`ISS-004`).
- `frontend/README.md` and several historical planning documents remain intentionally stale/conditional; current authoritative references are this document set and project trackers.
- Database table count is **31 application tables** plus `alembic_version` = 32 public schema tables. Older statements claiming 32 application tables were counting `alembic_version`; official docs are corrected.

---

## 8. Documentation Traceability

| Field | Value |
| :--- | :--- |
| **Status** | Active limitations and explicit non-claims for local-first demo. |
| **Location** | `docs/KNOWN_LIMITATIONS.md`, `docs/ML_MODEL_DOCUMENTATION.md`, `docs/DATASET_PROVENANCE.md`. |
| **Verification** | Readiness and models verified via backend/ai-model test runs and `real_inference_verification.json`. |
| **Evidence** | `76 passed` backend, `15 passed` ai-model, `0` READY families, no approved YOLO defect manifests, blocked shampoo dataset. |
| **Issues** | See active rows in `docs/14_KNOWN_ISSUES.md` and `docs/AI_MODEL_RISKS_AND_BLOCKERS.md`. |
| **Dependencies** | Dev 2 frontend verification/sign-off; approved target data or policy for `READY`; manual shampoo archive download; camera calibration; optional Supabase activation. |
| **Real vs Mock** | Real CPU artifacts/datasets verified separately from synthetic fixtures, mocked Supabase routing, and test doubles. |
