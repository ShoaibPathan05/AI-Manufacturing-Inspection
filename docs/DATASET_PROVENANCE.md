# DATASET_PROVENANCE.md — Approved Dataset Acquisition, Licenses, and Splits

> **Owner**: Developer 1 — Shoaib Pathan (Backend, Database & AI/ML Integration Lead)  
> **Status**: `VERIFIED_LOCAL` for VisA and BTAD; `BLOCKED_CLOUDFLARE_GATED` for Plastic Shampoo Bottle.  
> **Policy**: Approved public datasets only (`ai-model/configs/public_datasets_registry.yaml`). No unapproved dataset was downloaded. No dataset was relabeled as a different domain.  
> **Evidence Sources**: Raw archives under `ai-model/datasets/raw/` (gitignored), prepared splits under `ai-model/datasets/patchcore/` and `ai-model/datasets/yolo/`, and manifest `ai-model/manifests/dataset_inventory.json`.

---

## 1. Acquisition Summary

| Dataset | License | Archive Size (bytes) | Verified SHA-256 | Prepared Images | Status |
| :--- | :--- | ---: | :--- | ---: | :--- |
| VisA (Visual Anomaly) | CC BY 4.0 | 1,929,840,640 | `2eb8690c803ab37de0324772964100169ec8ba1fa3f7e94291c9ca673f40f362` | 5,016 PatchCore + 926 derived YOLO | **VERIFIED_LOCAL** |
| BTAD (BeanTech Anomaly Detection) | CC BY-SA 4.0 | 1,229,193,337 | `461c9387e515bfed41ecaae07c50cf6b10def647b36c9e31d239ab2736b10d2a` | 2,540 PatchCore; YOLO skipped | **VERIFIED_LOCAL** |
| Plastic Shampoo Bottle | CC BY 4.0 | 0 (not downloaded) | Expected `530f60bbc145c839b143542ec3793024792393067c87879d52e8f9c769f18506` | 0 | **BLOCKED_CLOUDFLARE_GATED** |

- **Raw archives preserved**: `ai-model/datasets/raw/VisA_20220922.tar` and `ai-model/datasets/raw/btad.zip`. Archives are not modified or re-encoded.
- **Extraction safety**: extraction uses `safe_extract_archive()` with tar/zip path-traversal rejection into `ai-model/datasets/raw/visa_extracted/` and `ai-model/datasets/raw/btad_extracted/`.
- **Unapproved datasets remain at 0 local images**: DeepPCB, AITEX, GC10-DET, MPDD, MVTec AD, and AutoVI have `download_approved_by_user: false` in `ai-model/configs/public_datasets_registry.yaml`. None were downloaded.
- **No synthetic data substitutes**: blocked Plastic Shampoo Bottle data was not replaced with generated images.

---

## 2. VisA (CC BY 4.0)

- **Source**: `https://amazon-visual-anomaly.s3.us-west-2.amazonaws.com/VisA_20220922.tar`
- **Publisher**: Amazon Science / AWS Open Data (ECCV 2022)
- **Required attribution**: Cite Zou et al., "SPot-the-Difference Self-Supervised Pre-training for Anomaly Detection and Segmentation", ECCV 2022, and credit Amazon Science.
- **Archive evidence**: 1,929,840,640 bytes; SHA-256 verified; 12,122 tar entries; 12,037 extracted files; 10,821 raw image files across 12 categories (9,621 normal + 1,200 anomalous).
- **Attribution files**: written next to every prepared directory (`ATTRIBUTION_AND_LICENSE.txt`).

### 2.1 Prepared PatchCore Profiles (`ai-model/datasets/patchcore/visa_*__top_down`)

Split policy: deterministic per-category split from VisA train/good normalized images (70/15/15) and VisA anomaly images (50/50 validation/test); exact SHA-256 cross-split duplicate guard; train/good contains only normal images. Validator: `ai_model.datasets.patchcore_validator.validate_patchcore_dataset` returned `valid=True` (0 errors) for all 5 profiles.

| Profile | Family | Raw normal / anomaly / masks | train/good | validation/good | validation/defect | test/good | test/defect | Prepared total | Validator near-dup warnings |
| :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `visa_pcb1__top_down` | `electronic_pcbs` | 1,004 / 100 / 100 | 703 | 145 | 50 | 148 | 49 | 1,095 | 1,609 |
| `visa_pcb2__top_down` | `electronic_pcbs` | 1,001 / 100 / 100 | 701 | 147 | 48 | 147 | 49 | 1,092 | 1,333 |
| `visa_pcb3__top_down` | `electronic_pcbs` | 1,006 / 100 / 100 | 704 | 105 | 46 | 127 | 41 | 1,023 | 13,222 |
| `visa_pcb4__top_down` | `electronic_pcbs` | 1,005 / 100 / 100 | 704 | 151 | 49 | 150 | 50 | 1,104 | 808 |
| `visa_capsules__top_down` | `plastic_products` (**PROXY_ONLY**) | 602 / 100 / 100 | 421 | 90 | 50 | 91 | 50 | 702 | 1 |
| **Total** | | | **3,233** | **638** | **243** | **663** | **239** | **5,016** | |

- Near-duplicate warnings are non-blocking validator warnings (dHash Hamming ≤ 3) and are listed in preparation logs; all profiles contain distinct SHA-256 images across splits.
- `visa_capsules` is tagged `product_family="plastic_products"` and is `PROXY_ONLY`; it is not a target-SKU accuracy claim.

### 2.2 Derived Mask-to-BBox YOLO Dataset (`ai-model/datasets/yolo/visa_pcb_v1`)

- Derived only from VisA PCB1–PCB4 anomalous masks using `mask_to_yolo_bboxes()` with explicit justification policy (`min_component_area_px=16`, `min_box_side_px=4`, `max_components_per_image=32`, `min_fill_ratio=0.08`). Defect-free PCB images are included as labeled-negative backgrounds (empty label files).
- Single derived class: `{0: "solder_defect"}` (mask-derived generic class, not an official multi-class VisA taxonomy). No custom YOLO fine-tuning was performed.
- Cross-split near-duplicate leakage pruning (`prune_cross_split_near_duplicates`, dHash Hamming ≤ 4) removed 138 validation images and 121 test images; matching label files were deleted together with images.
- Final validator result (`validate_yolo_dataset`): `valid=True`, 0 errors, 0 warnings, 0 near-duplicate pairs.
- Final counts: **train 839 images / 818 boxes; val 34 images / 46 boxes; test 53 images / 68 boxes** (total 926 images, 932 boxes).

---

## 3. BTAD (CC BY-SA 4.0)

- **Source**: `https://avires.dimi.uniud.it/papers/btad/btad.zip`
- **Publisher**: BeanTech s.r.l. / Mishra et al. (VT-ADL, IEEE ISIE 2021)
- **License note**: CC BY-SA 4.0 per upstream VT-ADL README; third-party Anomalib documentation cites CC BY-NC-SA 4.0. Treat as **PROXY_ONLY** for `plastic_products`; ShareAlike terms apply.
- **Required attribution**: Cite Mishra et al. ISIE 2021 and credit BeanTech s.r.l.
- **Archive evidence**: 1,229,193,337 bytes; SHA-256 verified; 2,856 zip entries; 2,831 extracted files; 2,540 raw images (2,250 ok + 290 ko) + 290 ground-truth masks across products 01/02/03.
- **YOLO skipped**: BTAD masks lack domain defect class labels; boxes were not invented.

### 3.1 Prepared PatchCore Profiles (`ai-model/datasets/patchcore/btad_*__top_down`)

Split policy: `train/ok` → `train/good`; official `test/ok` split deterministically in half between `validation/good` and `test/good`; official `test/ko` split deterministically in half between `validation/defect` and `test/defect`, with matching ground-truth masks copied. Cross-split exact SHA-256 dedup only (low-detail dHash collisions were fixed to not drop distinct validation/test images). Validator: `valid=True` (0 errors) for all 3 profiles.

| Profile | Family | Raw ok / defect | train/good | validation/good | validation/defect | test/good | test/defect | Prepared total |
| :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `btad_01__top_down` | `plastic_products` (**PROXY_ONLY**) | 421 / 49 | 400 | 10 | 24 | 11 | 25 | 470 |
| `btad_02__top_down` | `plastic_products` (**PROXY_ONLY**) | 429 / 200 | 399 | 15 | 100 | 15 | 100 | 629 |
| `btad_03__top_down` | `plastic_products` (**PROXY_ONLY**) | 1,400 / 41 | 1,000 | 200 | 20 | 200 | 21 | 1,441 |
| **Total** | | | **1,799** | **225** | **144** | **226** | **146** | **2,540** |

---

## 4. Plastic Shampoo Bottle (CC BY 4.0) — BLOCKED

- **Source**: `https://data.mendeley.com/datasets/kthmmbsh8t/1` (DOI `10.17632/kthmmbsh8t.1`)
- **License**: CC BY 4.0; expected archive SHA-256 `530f60bbc145c839b143542ec3793024792393067c87879d52e8f9c769f18506`.
- **Observed blocker**: the Mendeley `file_downloaded` endpoint is Cloudflare-gated; automated local download failed/was not bypassed. No archive exists under `ai-model/datasets/raw/`; `local_archive_present=false`.
- **Impact**: `bottles_packaging` has 0 local family-tagged images and no prepared model. To unblock: download the archive in a browser, save it under `ai-model/datasets/raw/`, verify SHA-256, then run `prepare_approved_datasets.py --dataset plastic_shampoo_bottle`.
- **Counts**: unverified; preparation reports 0 images until a valid archive is supplied.

---

## 5. Merged Inventory & Real vs Synthetic

- Merged inventory: [`ai-model/manifests/dataset_inventory.json`](../ai-model/manifests/dataset_inventory.json) (`schema_version: 1.0`), containing `visa`, `btad`, and `plastic_shampoo_bottle` records plus verified archive metadata.
- **Prepared image totals**: 7,556 PatchCore images (VisA 5,016 + BTAD 2,540); 926 derived YOLO images; 13,361 raw downloaded images total (10,821 VisA + 2,540 BTAD).
- **Real vs synthetic**: All counts above refer to real local dataset files on disk. The 12 demo items in `GET /api/v1/demo/samples` remain programmatically generated synthetic fixtures (`sample_origin="synthetic_demo_fixture"`, `is_real_dataset=false`); no `ai-model/datasets/demo_public/*/sample_manifest.json` real-sample catalog exists yet.
- **Dataset provenance DB**: local PostgreSQL `dataset_registry` / `dataset_provenance` tables mirror approved catalog entries via `POST /api/v1/admin/registries/sync`; runtime coverage endpoints compute counts live from disk manifests.
