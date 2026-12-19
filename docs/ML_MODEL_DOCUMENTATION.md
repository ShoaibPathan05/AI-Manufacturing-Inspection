# ML_MODEL_DOCUMENTATION.md — Local CPU Vision Runtime, Approved PatchCore Banks, and Readiness

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)
> **Last Updated**: 2026-12-19
> **Status**: `VERIFIED_LOCAL_CPU_RUNTIME` — real ONNX Runtime CPU inference executed on local artifacts; `8` approved PatchCore banks; `0` approved defect-specific YOLO models; `0` product families `READY`.
> **Evidence**: [`ai-model/manifests/`](../ai-model/manifests), [`ai-model/reports/real_inference_verification.json`](../ai-model/reports/real_inference_verification.json), [`docs/TEST_REPORT.md`](TEST_REPORT.md).

---

## 1. Runtime Architecture

The ML runtime has two independent channels. They never share scores and never fabricate missing output:

| Channel | Artifact / Runtime | Output Fields | Current State |
| :--- | :--- | :--- | :--- |
| Known-defect detection | Pretrained `yolo26s.pt` / exported `yolo26s.onnx` on ONNX Runtime CPU or Ultralytics | `defect_type`, `confidence`, normalized `bbox` | **COCO-80 general object detector only; NOT a defect model.** No defect-specific checkpoint exists. |
| Unknown-anomaly detection | `WideResNet50-2` `layer2+layer3` ONNX extractor + product/profile-isolated PatchCore NPZ memory banks | `defect_type="Unknown anomaly"`, `anomaly_score`, normalized `bbox`, heatmap PNG | **8 approved banks** (VisA PCB1–4, VisA capsules, BTAD 01–03); CPU runtime verified. |

Backend quality scoring (`quality_score` `0–100`, `decision` `PASS`/`FAIL`/`MANUAL_REVIEW`) is deterministic backend logic. It does not come from either model. Unavailable model output, unresolved unknown anomaly, or model disagreement resolves to `MANUAL_REVIEW`; absent outputs stay `null`, never `0`.

---

## 2. Verified Model Artifacts

| Artifact | Role | Location | Size (bytes) | SHA-256 |
| :--- | :--- | :--- | ---: | :--- |
| Pretrained `yolo26s.pt` | COCO-80 general detector (80 classes, not defects) | `ai-model/weights/pretrained/yolo26s.pt` | `20,422,725` | `646f8bc3fe0a656803d95c294f7852321748cb29d13466a1af8862e2db384a1b` |
| `yolo26s.onnx` | ONNX export of the same COCO-80 detector | `ai-model/weights/pretrained/yolo26s.onnx` | `38,233,251` | `2143e3c6f9fabe263ab80d165d9eafcd77393f1650769213561b96f4cc3ea92e` |
| `wideresnet50_2_layer23.onnx` | PatchCore `layer2+layer3` feature extractor (`IMAGENET1K_V2`) | `ai-model/patchcore_artifacts/backbones/wideresnet50_2_layer23.onnx` (+ `.onnx.data`) | `225,464` (+ `99,371,008`) | `be55b5020b5d382dfed17b4804e0dfa1b25e273f84293dabee1a2c5f1ab2c6dc` |
| 8 PatchCore memory banks | Profile-isolated NPZ coreset memory banks | `ai-model/patchcore_artifacts/<profile>/memory_bank.npz` | `710,488`–`713,879` each | Per-manifest checksums match on disk |

**Note on YOLO26s**: `yolo26s.pt` is the official pretrained checkpoint (Ultralytics license terms apply; AGPL-3.0 / Enterprise noted in dataset/license records). It has not been fine-tuned, and no defect-specific `best.pt`, defect-specific `.onnx`, or relabeled COCO class map exists. Runtime must not present COCO classes (`person`, `car`, etc.) as manufacturing defects.

---

## 3. Approved PatchCore Memory Banks and Untouched-Test Metrics

All 8 manifests are in `ai-model/manifests/patchcore-<profile>-top-down__v1.0.0.json` with `status: "approved"`. Banks were built from verified `train/good` images only, with `max_train_images=60` and `coreset_samples=512` for CPU feasibility. Thresholds were calibrated on the validation split only; the metrics below are evaluated on the untouched held-out test split. `PRO@0.30` is the per-region overlap score at 30% threshold.

| Model ID | Family / Mapping | Threshold | Test Images | Image AUROC | Pixel AUROC | PRO@0.30 | Precision | Recall | F1 | FPR | FNR | Mean ms | P95 ms | Bank Bytes | SHA-256 |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `patchcore-btad-01-top-down` | `plastic_products` (`PROXY_ONLY`) | `0.4` | 36 | 0.9636 | 0.9547 | 0.6433 | 0.9583 | 0.92 | 0.9388 | 0.0909 | 0.08 | 4849.94 | 6968.99 | 713,879 | `57800cdcb538653b5ae8500929a2634a956e2eea78724614fe6547a0a3e9865f` |
| `patchcore-btad-02-top-down` | `plastic_products` (`PROXY_ONLY`) | `0.383412` | 115 | 0.698 | 0.9573 | 0.4231 | 0.9189 | 0.68 | 0.7816 | 0.4 | 0.32 | 936.57 | 1287.02 | 711,739 | `2e4c0a3e45e263caf5cace1166417e261a7e9e7c44b03177714f329b3bc083f3` |
| `patchcore-btad-03-top-down` | `plastic_products` (`PROXY_ONLY`) | `0.488364` | 221 | 0.9964 | 0.9959 | 0.9886 | 1.0 | 0.6667 | 0.8 | 0.0 | 0.3333 | 1305.94 | 2355.35 | 711,563 | `adcce9551b41435eb4193b3e21a90964a9f5233b18977594aecd2f514b7ed799` |
| `patchcore-visa-capsules-top-down` | `plastic_products` (`PROXY_ONLY`) | `0.34984` | 141 | 0.789 | 0.909 | 0.5549 | 0.4153 | 0.98 | 0.5833 | 0.7582 | 0.02 | 2162.59 | 3324.28 | 710,916 | `755b0842bc645b8e2a52cdfe7489cc90336dc53df89fc628de644e7229668966` |
| `patchcore-visa-pcb1-top-down` | `electronic_pcbs` (`LIMITED`) | `0.415692` | 197 | 0.8428 | 0.9566 | 0.679 | 0.5 | 0.4286 | 0.4615 | 0.1419 | 0.5714 | 1268.17 | 1595.92 | 711,537 | `d58536ca8f3ab87ed68f86911365d4e4848cc32053b4c8f3e60dee9701deabd3` |
| `patchcore-visa-pcb2-top-down` | `electronic_pcbs` (`LIMITED`) | `0.42763` | 196 | 0.7203 | 0.8865 | 0.7932 | 0.56 | 0.2857 | 0.3784 | 0.0748 | 0.7143 | 758.83 | 884.33 | 711,220 | `ebe865709ade11aad7cab72e2186f8fc4376de365412eb69578368c807f9a376` |
| `patchcore-visa-pcb3-top-down` | `electronic_pcbs` (`LIMITED`) | `0.443843` | 168 | 0.7242 | 0.9201 | 0.5622 | 0.4103 | 0.3902 | 0.4 | 0.1811 | 0.6098 | 287.83 | 347.78 | 710,488 | `eed1ca28b9af760a5a5deb143c81ec09fde6d57f510c12e761472198263bd9cd` |
| `patchcore-visa-pcb4-top-down` | `electronic_pcbs` (`LIMITED`) | `0.413884` | 200 | 0.9149 | 0.9566 | 0.7309 | 0.6875 | 0.66 | 0.6735 | 0.1 | 0.34 | 1829.28 | 3010.18 | 711,410 | `1a9c18984e6f469282e8113f781e2723193740b799503040d72a4a524e721d25` |

**Quality caveat**: several profiles have weak test recall (`pcb2` 0.2857, `pcb3` 0.3902, `pcb1` 0.4286) or high FPR (`btad_02` 0.4, `capsules` 0.7582). These are real measured results on bounded CPU banks, not production-tuned performance. `plastic_products` banks are explicitly `PROXY_ONLY`.

---

## 4. Real CPU Inference Verification (Single-Sample Smoke Evidence)

Executed via `ai-model/scripts/verify_real_inference.py` and recorded in `ai-model/reports/real_inference_verification.json` (`device: "cpu"`, `python: "3.11.9"`, `real_data_only: true`). This is runtime evidence, separate from aggregate metrics in Section 3.

- **`yolo26s.pt` and `yolo26s.onnx`**: ran on real VisA image `visa_pcb1__top_down/test/good/0854.JPG` (`1404x1070`). Both produced `0` detections at confidence `0.25`; `pt_vs_onnx_top1.both_empty = true`. This confirms runtime functionality of a COCO detector, not defect detection.
- **`wideresnet50_2_layer23.onnx`**: ran on real CPU, produced a float32 feature embedding of shape `[784, 384]` with L2 norm `1.0` (min and max `1.0`).
- **8 approved PatchCore banks**: all checksums matched their manifests, real CPU inference ran on one real `test/good` and one real `test/defect` sample per profile, and all 16 heatmaps started with a valid PNG signature. Below-threshold results had `mask_pixel_count=0` and `bbox=null`.

| Model ID | Threshold | Good Sample Score | Good Flagged | Defect Sample Score | Defect Flagged |
| :--- | ---: | ---: | :--- | ---: | :--- |
| `patchcore-btad-01-top-down` | `0.4` | 0.425867 | `true` | 0.810165 | `true` |
| `patchcore-btad-02-top-down` | `0.383412` | 0.392369 | `true` | 0.503467 | `true` |
| `patchcore-btad-03-top-down` | `0.488364` | 0.390745 | `false` | 0.556524 | `true` |
| `patchcore-visa-capsules-top-down` | `0.34984` | 0.351368 | `true` | 0.478857 | `true` |
| `patchcore-visa-pcb1-top-down` | `0.415692` | 0.449871 | `true` | 0.786654 | `true` |
| `patchcore-visa-pcb2-top-down` | `0.42763` | 0.391862 | `false` | 0.362005 | `false` |
| `patchcore-visa-pcb3-top-down` | `0.443843` | 0.374818 | `false` | 0.536243 | `true` |
| `patchcore-visa-pcb4-top-down` | `0.413884` | 0.382293 | `false` | 0.391022 | `false` |

Single-sample outcomes are smoke observations only. They do not replace the held-out test metrics and do not establish production accuracy.

---

## 5. Runtime Health and Readiness Resolution

Verified through backend tests and live service inspection against the isolated test database:

- `inspect_model_health`: `overall_status = "partial"`, `yolo_defect_ready = false`, `patchcore_ready = true`, `8` approved PatchCore manifests, `approved_yolo_models = []`.
- Current family readiness (`GET /api/v1/models/readiness`; no family is `READY`):
  - `electronic_pcbs`: `LIMITED` (4 approved PatchCore profiles).
  - `plastic_products`: `PROXY_ONLY` (4 approved PatchCore profiles, proxy mapping).
  - `metal_components`, `automotive_parts`, `textile_fabric`, `bottles_packaging`: `INSUFFICIENT_REFERENCE_DATA`.
- Readiness labels used by the system: `READY`, `LIMITED`, `PROXY_ONLY`, `MODEL_UNAVAILABLE`, `INSUFFICIENT_REFERENCE_DATA`, `MANUAL_REVIEW_REQUIRED`.
- Runtime resolution requires an `approved` manifest plus a matching SHA-256 checksum and matching `product_profile` / camera view isolation. Config alone never marks a model or family `READY`.
- No public API workflow currently marks a product's `reference_profile_status` as `READY` from uploaded reference images. Backend inference integration tests use direct READY `ProductInferenceContext` or isolated test DB records; demo/e2e paths use explicit test doubles.

---

## 6. Known Gaps and Evidence Boundaries

- No defect-specific YOLO checkpoint exists. Custom YOLO fine-tuning was not performed, and COCO classes are not relabeled as defects.
- No product family or product reference profile is publicly `READY`; PatchCore bank availability does not imply production release.
- `affected_area_mm2` remains `null` without verified camera calibration; pixel area/ratio and normalized boxes are returned instead.
- Plastic Shampoo Bottle dataset is Cloudflare-gated and has `0` local images; no synthetic substitute was used.
- The manifest `notes` field still carries draft wording about "pending validation calibration" even though manifest `status` is `approved` and `validation_metrics.calibrated_on` is `validation`. Runtime readiness gates on status, profile isolation, and checksums; metrics and approval status are authoritative.
- The 12-step demo (`backend/scripts/run_public_demo_e2e.py`) uses explicitly labeled synthetic fixtures and test doubles. It verifies backend orchestration, not real model accuracy.

---

## 7. Documentation Traceability

| Field | Value |
| :--- | :--- |
| **Status** | Local CPU inference verified; 8 approved PatchCore banks; no defect YOLO; zero public `READY` families. |
| **Location** | `ai-model/`, `ai-model/manifests/`, `ai-model/patchcore_artifacts/`, `ai-model/weights/`, `backend/app/integrations/ai_model/`. |
| **Verification** | `ai-model` tests: `15 passed in 48.46s`; backend suite: `76 passed, 1 warning in 123.56s`; real CPU report generated. |
| **Evidence** | `ai-model/reports/real_inference_verification.json`; 8 `patchcore-*.json` manifests; benchmark metrics above. |
| **Issues** | Weak recall/FPR on several bounded CPU banks; proxy-only profiles; no calibrated `mm²`; no defect YOLO; no public READY workflow. |
| **Dependencies** | Approved VisA/BTAD datasets; CPU ONNX Runtime `1.22.1`; backend readiness and frontend live E2E pending. |
| **Real vs Mock** | Sections 2–4 use real local artifacts and real dataset images; backend demo fixtures and test doubles are separate and never reported as real ML predictions. |
