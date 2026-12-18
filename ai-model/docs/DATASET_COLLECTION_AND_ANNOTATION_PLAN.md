# Dataset Collection, Licensing & Annotation Plan (`PUBLIC_DATASETS_ONLY_DEMO`)

> **Owner**: Developer 1 — Shoaib Pathan  
> **Status**: `LICENSE_AUDIT_COMPLETE — DOWNLOADS_PENDING_USER_APPROVAL` (`ai-model/configs/public_datasets_registry.yaml` verified `2026-12-18`; zero unapproved datasets downloaded)  
> **Target Architectures**: **`YOLO26s`** (`yolo26s.pt` / `[1, 300, 6]` ONNX) for known defects + per-product/view isolated **PatchCore** for unknown anomalies

---

## 1. License-Verified Public Industrial Dataset Catalog (`2026-12-18`)

> **Mandatory License Discipline**: GitHub repository code licenses **never** override dataset image/annotation licenses. Datasets below remain undownloaded (`local_image_count = 0`) pending explicit user download approval.

| Dataset Key | Original Publisher & Download URL | Image License & Annotation License | Attribution / Commercial / Redistribution Restrictions | Model Training Permission | Families & Role |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`visA`** (`VisA`) | Amazon Science / AWS Open Data · [github.com/amazon-science/spot-diff](https://github.com/amazon-science/spot-diff) | **Image & Annotation**: `CC BY 4.0` (image labels + pixel masks; `10,821` total: `9,621` good, `1,200` defect) | Cite Zou et al. ECCV 2022 + credit Amazon Science. **Commercial permitted** with attribution & license notice on redistribution. | Permitted under `CC BY 4.0` upon user download approval | `electronic_pcbs` (`pcb1..pcb4`: `4,016`/`400`), `plastic_products` (`capsules` proxy), `bottles_packaging` |
| **`plastic_shampoo_bottle`** | Fakhra Aftab & Majida Kazmi · [data.mendeley.com/datasets/kthmmbsh8t/1](https://data.mendeley.com/datasets/kthmmbsh8t/1) | **Image & Annotation**: `CC BY 4.0` (native bounding boxes: `LAOB`, `DOB`, `SOB`, `POB`, `LTOB`) | Cite DOI `10.17632/kthmmbsh8t.1`. **Commercial permitted** with attribution. | Permitted under `CC BY 4.0` upon user download approval | `bottles_packaging` (primary), `plastic_products` (blow-molded container proxy only) |
| **`btad`** (`BTAD`) | BeanTech s.r.l. / Mishra et al. · [github.com/pankajmishra000/VT-ADL](https://github.com/pankajmishra000/VT-ADL) | **Image & Annotation**: `CC BY-SA 4.0` (pixel masks; `1,799` images) | Cite Mishra et al. ISIE 2021 + credit BeanTech s.r.l. **Commercial permitted under ShareAlike (SA)**. | Permitted upon approval (`PROXY_ONLY` for plastics) | `plastic_products` (**`PROXY_ONLY`**) |
| **`deeppcb`** (`DeepPCB`) | `tangsanli5201` / Peking Univ. · [github.com/tangsanli5201/DeepPCB](https://github.com/tangsanli5201/DeepPCB) | **Image & Annotation**: README states `"You can only use this dataset for research purpose"` (**GitHub `MIT` LICENSE covers repo code ONLY, NOT dataset images**; `3,000` paired bbox images) | Cite DeepPCB paper & credit author. **Commercial NOT cleared**. Do not redistribute outside approved terms. | Research / hackathon demo only upon explicit user approval | `electronic_pcbs` |
| **`aitex`** (`AITEX` AFID) | AITEX & UPV · [aitex.es/afid](https://www.aitex.es/afid/) | **Image & Annotation**: `CC BY-NC-ND 4.0` (`245` images: `140` defect-free, `105` defective + PNG masks) | Cite Silvestre-Blanes et al. 2019. **Strictly Non-Commercial (NC) + NoDerivatives (ND)** — no commercial use or external redistribution of converted image sets. | Non-commercial research/demo only upon explicit user approval | `textile_fabric` |
| **`gc10_det`** (`GC10-DET`) | `lvxiaoming2019` / Tianjin Univ. · [github.com/lvxiaoming2019/GC10-DET-Metallic-Surface-Defect-Datasets](https://github.com/lvxiaoming2019/GC10-DET-Metallic-Surface-Defect-Datasets) | **Image & Annotation**: **`UNCLEAR`** (GitHub repo has no `LICENSE` file; *Sensors 2020* paper is `CC BY 4.0`; native bboxes) | Cite Lv et al. *Sensors 2020*. **Treat as restricted**; no mirroring or commercial use until upstream owner clarifies license. | Blocked / requires explicit user approval | `metal_components` |
| **`mpdd`** (`MPDD`) | `stepanje` / Brno Univ. of Tech. · [github.com/stepanje/MPDD](https://github.com/stepanje/MPDD) | **Image & Annotation**: `CC BY-NC-SA 4.0` (pixel masks across 6 metallic objects) | Credit Jezova / Stepán / BUT. **Strictly Non-Commercial (NC) + ShareAlike (SA)**. | Non-commercial research/demo only upon user approval | `metal_components`, `automotive_parts` |
| **`mvtec_ad`** (`MVTec AD`) | MVTec Software GmbH · [mvtec.com/company/research/datasets/mvtec-ad](https://www.mvtec.com/company/research/datasets/mvtec-ad) | **Image & Annotation**: `CC BY-NC-SA 4.0` (pixel PNG masks; non-commercial only unless separate license purchased) | Cite Bergmann et al. **Strictly Non-Commercial (NC) + ShareAlike (SA)**. | Academic / non-commercial demo ONLY upon user approval | `metal_components`, `electronic_pcbs`, `plastic_products`, `textile_fabric`, `bottles_packaging` |
| **`autovi`** (`AutoVI`) | Renault Group, UTC, OPMobility, Continental · [autovi.utc.fr](https://autovi.utc.fr) | **Image & Annotation**: `CC BY-NC-SA 4.0` (Zenodo `10.5281/zenodo.10574836`, pixel masks) | Cite AutoVI consortium. **Strictly Non-Commercial (NC) + ShareAlike (SA)**. | Non-commercial research/demo only upon user approval | `automotive_parts` |

*(Additional note: Kaggle Casting Product Image Data is `CC BY-NC-ND 4.0` image classification without bounding boxes.)*

---

## 2. Six-Family Coverage Status Summary (`build_six_family_coverage_report`)

1. **`metal_components`**: `DATASET_PENDING_APPROVAL` (`GC10-DET` unclear license / `MPDD` & `MVTec AD` CC BY-NC-SA 4.0; `0` local images).
2. **`automotive_parts`**: `DATASET_PENDING_APPROVAL` (`AutoVI` & `MPDD` CC BY-NC-SA 4.0 non-commercial pixel masks; commercial-cleared automotive bbox dataset `DATASET_BLOCKED`; `0` local images).
3. **`plastic_products`**: `PROXY_ONLY` (`BTAD` CC BY-SA 4.0 & `VisA/capsules` & `Plastic Shampoo Bottle` CC BY 4.0 are industrial/packaging proxies only — never claim proxy scores prove general molded-part production accuracy; `0` local images).
4. **`electronic_pcbs`**: `DATASET_PENDING_APPROVAL` (`VisA pcb1-4` CC BY 4.0 for PatchCore & justified masks + `DeepPCB` research-only native bboxes; `0` local images).
5. **`textile_fabric`**: `DATASET_PENDING_APPROVAL` (`AITEX` CC BY-NC-ND 4.0 + `MVTec carpet/leather` CC BY-NC-SA 4.0; no commercial-cleared textile dataset yet; `0` local images).
6. **`bottles_packaging`**: `DATASET_PENDING_APPROVAL` (`Plastic Shampoo Bottle` CC BY 4.0 native bboxes + `MVTec bottle` CC BY-NC-SA 4.0 / `VisA`; `0` local images).

---

## 3. Justified Mask-to-Bounding-Box Rules (`YOLO26s`) & Leakage QA

1. **Pixel Mask -> `YOLO26s` Bounding-Box Conversion (`ai_model/datasets/mask_converter.py`)**:
   - Connected components are converted to tight normalized `[x_center, y_center, width, height]` boxes (`annotation_provenance="derived_from_pixel_mask"`) **only** when they pass minimum area (`>= 16 px`), minimum side (`>= 4 px`), minimum fill ratio (`>= 0.08`), and maximum component fragmentation (`<= 32` components/image).
   - Weak/approximate elliptical masks (`is_weak_elliptical_mask=True`, e.g., DAGM) and speckled masks are explicitly rejected for YOLO training (`justified=False`) so `YOLO26s` is never trained on inaccurate boxes.
2. **Pre-Training QA Gates**:
   - `validate_yolo_dataset` checks license fields, normalized `[0,1]` boxes, corrupt images, exact SHA-256 duplicates, dHash leakage, and session/batch disjointness.
   - `validate_patchcore_dataset` enforces strict per-product/per-view isolation and rejects any defective sample in `train/good/`.
