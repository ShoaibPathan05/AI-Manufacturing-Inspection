# Dataset Research & Public-Dataset Policy (`PUBLIC_DATASETS_ONLY_DEMO`)

- **Owner**: Developer 1 — Shoaib Pathan (AI/ML Integration Lead; *9 public datasets audited; 3 approved by user: VisA, Plastic Shampoo Bottle, BTAD*)
- **Progress Status**: `ACQUISITION_IN_PROGRESS — COLAB_PREP_COMPLETE` (`public_datasets_registry.yaml`, `prepare_approved.py`, `prepare_approved_datasets.py`, `download_approved_datasets.py` implemented; `btad.zip` `180 MB / 1.14 GB` & `VisA_20220922.tar` `152 MB / 1.79 GB` resume-ready locally; Mendeley bottle `.rar` gated by Cloudflare browser verification)

---

## 1. Final Policy Summary

Our hackathon demonstration uses **public industrial datasets only** (never private factory cameras or proprietary customer images), covers all **6 configured product families** (`metal_components`, `automotive_parts`, `plastic_products`, `electronic_pcbs`, `textile_fabric`, `bottles_packaging`), targets **`YOLO26s`** (`yolo26s.pt` / NMS-free `[1, 300, 6]` ONNX) for known defects, and maintains per-product/per-view isolated **PatchCore** memory banks for unknown anomalies.

---

## 2. Verified Candidate Datasets (`2026-12-18`)

See [../../ai-model/docs/DATASET_COLLECTION_AND_ANNOTATION_PLAN.md](../../ai-model/docs/DATASET_COLLECTION_AND_ANNOTATION_PLAN.md) and [../../ai-model/configs/public_datasets_registry.yaml](../../ai-model/configs/public_datasets_registry.yaml) for all 9 mandatory license fields per dataset:

| Dataset | Publisher | Image / Annotation License | Commercial Status | Target Families | Local Count |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **VisA** | Amazon Science (`spot-diff`) | `CC BY 4.0` | Permitted w/ attribution | `electronic_pcbs` (`pcb1..4`), `plastic_products` (`capsules` proxy), `bottles_packaging` | `0` (`PENDING`) |
| **Plastic Shampoo Bottle** | Aftab & Kazmi (Mendeley `kthmmbsh8t/1`) | `CC BY 4.0` (bboxes) | Permitted w/ attribution | `bottles_packaging`, `plastic_products` (container proxy) | `0` (`PENDING`) |
| **BTAD** | BeanTech (`VT-ADL`) | `CC BY-SA 4.0` (masks) | Permitted under ShareAlike | `plastic_products` (**`PROXY_ONLY`**) | `0` (`PENDING`) |
| **DeepPCB** | `tangsanli5201` (Peking Univ.) | README Research-Only (`MIT` code only) | **NOT cleared commercially** | `electronic_pcbs` | `0` (`PENDING`) |
| **AITEX (AFID)** | AITEX / UPV | `CC BY-NC-ND 4.0` | Strictly Non-Commercial / NoDerivs | `textile_fabric` | `0` (`PENDING`) |
| **GC10-DET** | `lvxiaoming2019` / Tianjin Univ. | `UNCLEAR` (repo lacks `LICENSE`) | Blocked / unclear | `metal_components` | `0` (`PENDING`) |
| **MPDD** | `stepanje` / BUT | `CC BY-NC-SA 4.0` | Strictly Non-Commercial | `metal_components`, `automotive_parts` | `0` (`PENDING`) |
| **MVTec AD** | MVTec Software GmbH | `CC BY-NC-SA 4.0` | Strictly Non-Commercial | `metal_components`, `electronic_pcbs`, `plastic_products`, `textile_fabric`, `bottles_packaging` | `0` (`PENDING`) |
| **AutoVI** | Renault / UTC / Continental (`Zenodo 10574836`) | `CC BY-NC-SA 4.0` | Strictly Non-Commercial | `automotive_parts` | `0` (`PENDING`) |

*(6-Family Coverage: `plastic_products` is explicitly classified `PROXY_ONLY`; the other 5 families are `DATASET_PENDING_APPROVAL` with `0` local images downloaded.)*

---

## 3. Tasks

- [x] Verify publisher, download URL, separate image/annotation licenses, attribution, commercial/redistribution restrictions, and training permission across all 9 public industrial datasets (`2026-12-18`).
- [x] Implement machine-readable `public_datasets_registry.yaml`, `prepare_approved.py` (`VisA`, `BTAD`, `Plastic Shampoo Bottle`), justified `mask_to_yolo_bboxes()` converter (rejecting weak elliptical/speckle masks), `build_six_family_coverage_report()`, `yolo26s.pt` checkpoint verification (`20,422,725` bytes), `WideResNet50-2` ONNX extractor (`backbone_onnx.py`), and Google Colab T4 notebook (`YOLO26s_and_PatchCore_Colab_GPU.ipynb`).
- [x] Expose public-dataset coverage and strictly separated demo sample fixtures via `GET /api/v1/product-families`, `GET /api/v1/demo/samples`, and `GET /api/v1/demo/samples/{sample_id}/image`, verified by a 12-step E2E demo workflow.
- [ ] Complete `VisA`/`BTAD` downloads + manual Mendeley browser download (`SHA-256: 530f60...`), then execute `YOLO26s` & `WideResNet50-2` PatchCore training inside Google Colab Free T4 GPU (`YOLO26s_and_PatchCore_Colab_GPU.ipynb`).
