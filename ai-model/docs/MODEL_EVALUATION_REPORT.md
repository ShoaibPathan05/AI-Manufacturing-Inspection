# Model Evaluation Report — Honest Separation of Evidence

> **Owner**: Developer 1 — Shoaib Pathan  
> **Strict Honesty Policy**: Real-world industrial training metrics (`NEU-DET`, `GC10-DET`, `DeepPCB`, `AITEX`, `MVTec AD`, `KolektorSDD2`) are **`NOT_RUN / BLOCKED`** because no industrial datasets have been downloaded locally and no CUDA GPU training environment (`torch`/`ultralytics`/`anomalib`) is installed on this host. Metrics below strictly separate **Category A (Unit/Synthetic Pipeline Checks)** from **Category B/C/D (Unverified Real Industrial Evaluation)**.

---

## 1. Test Evidence Categories

| Category | Scope | Status | Exact Command / Result |
| :--- | :--- | :--- | :--- |
| **A. Unit & Synthetic Pipeline Checks** | Taxonomy mapping, multi-product manifest isolation & rollback, SHA-256 verification, YOLO dataset/leakage validator, justified mask-to-bbox rules (`mask_to_yolo_bboxes`), approved `BTAD`/`VisA`/`Shampoo Bottle` preparation & leak-checks (`prepare_approved.py`), `WideResNetOnnxFeatureExtractor` checksum/runtime contract, Colab assets (`YOLO26s_and_PatchCore_Colab_GPU.ipynb`), 6-family public catalog honesty, YOLO26s `[1, 300, 6]` ONNX & letterbox math, `mAP@50`/`mAP@50-95` evaluator, PatchCore NPZ coreset calibration & `PRO@0.30` | **`PASS` (`15 passed`)** | `$env:PYTHONPATH="ai-model/src"; python -m pytest -v -rs -p no:cacheprovider ai-model/tests` -> **`15 passed, 0 failed, 0 skipped`** |
| **A2. Backend Integration w/ NPZ Fixture + Mocks + PostgreSQL** | Multi-product registry isolation, approved `YOLO26s` + PatchCore NPZ manifest orchestration & incompatible-family fallback, calibrated `mm²` vs `null`, `quality_rules` product overrides, 4-bucket metadata (`0003`), mocked Supabase routing, human review + `feedback-dataset`, `GET /api/v1/product-families`, `GET /api/v1/demo/samples`, and 12-step reproducible public demo (`run_public_demo_e2e.py`) | **`PASS` (`65 passed`)** | `python -m pytest -v -rs -p no:cacheprovider` (with `APP_ENV=test` on PostgreSQL `16.16` `manufacturing_inspection_test`) -> **`65 passed, 0 failed, 0 skipped`** |
| **B. Real Trained YOLO26s & WideResNet50-2 PatchCore Models** | Real defect precision/recall, `mAP@50`, `mAP@50-95`, image/pixel `AUROC`, `PRO@0.30`, false-positive rate on VisA/BTAD/Plastic Shampoo Bottle held-out splits | **`COLAB_READY / BLOCKED_LOCALLY`** | Pretrained `yolo26s.pt` downloaded (`20,422,725` bytes, SHA-256 `646f8bc...`); local laptop lacks GPU + PyTorch R2 CDN timed out; VisA (`152 MB`/`1.79 GB`) & BTAD (`180 MB`/`1.14 GB`) resume-ready; Mendeley bottle `.rar` gated by Cloudflare Turnstile |
| **C. Live Supabase Storage Integration** | Upload/download/signed-URL/delete against live remote private buckets (`inspection-images`, `reference-images`, `inspection-evidence`, `inspection-reports`) | **`BLOCKED`** | `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` empty in `backend/.env` |
| **D. Cross-Module Live Acceptance (`frontend/` + `ai-model/` + `backend/`)** | End-to-end UI + real vision models | **`BLOCKED`** | `frontend/` only contains `README.md`; real weights pending Phase 7/9 |

---

## 2. Recorded Real-Dataset Model Benchmarks

| Model ID | Product Family / Profile | Dataset Version | Test Split Counts | Precision / Recall / `mAP@50` | Image / Pixel `AUROC` / `PRO` | Mean Latency (ms) | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| *None approved yet* | — | — | — | — | — | — | `BLOCKED` pending Colab/GPU training on approved dataset |
