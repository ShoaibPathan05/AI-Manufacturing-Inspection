# Dataset Research & Selection

- **Owner**: Developer 1 — Backend Developer 1 (AI/ML & Computer Vision)
- **Progress Status**: `IN RESEARCH` (No dataset downloaded or verified yet)

---

## 1. Objectives

Evaluate publicly available manufacturing defect datasets for:
1. Alignment with target defect categories (`scratch`, `crack`, `dent`, `hole`, `other`).
2. Availability of bounding-box annotations (for localization + classification).
3. Dataset size and download feasibility within a 24-hour hackathon.
4. Permissive academic/open-source licensing.

---

## 2. Candidate Datasets (`PROPOSED` Evaluation List)

| Dataset Name | Target Material / Domain | Annotation Type | Candidate Classes | Source / Reference | Selection Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **NEU Surface Defect Database (NEU-DET)** | Hot-rolled steel strip | Bounding boxes (XML/YOLO) & classification | Crazing, inclusion, patches, pitted surface, rolled-in scale, scratches | Northeastern University / Kaggle / Roboflow | `CANDIDATE` |
| **GC10-DET** | Metallic surface defects | Bounding boxes | Punching, weld line, crescent gap, water spot, oil spot, silk spot, inclusion, rolled pit, crease, waist folding | GitHub / Kaggle | `CANDIDATE` |
| **MVTec AD** | Industrial textures & objects | Image-level + pixel segmentation masks | Bottle, cable, capsule, metal nut, screw, tile, wood, etc. (crack, hole, scratch, dent) | MVTec Software (`mvtec.com`) | `CANDIDATE` |
| **KolektorSDD / KolektorSDD2** | Electrical commutator surfaces | Pixel-level defect masks | Surface cracks / microscopic defects | Visual Cognitive Systems Lab | `CANDIDATE` |
| **Roboflow Manufacturing / Metal Defect Datasets** | Mixed industrial parts | YOLO / COCO bounding boxes | Scratches, dents, holes, cracks (varies by dataset) | Roboflow Universe | `CANDIDATE` |

> *Note: Do not record sample counts, splits, or image resolutions here until Developer 1 actually downloads and inspects the chosen dataset.*

---

## 3. Tasks

- [ ] Inspect class distributions and annotation formats of top 2 candidates (`NEU-DET` and `GC10-DET` / Roboflow).
- [ ] Verify license compatibility for hackathon usage.
- [ ] Download selected dataset locally into `datasets/` (gitignored raw files) and document exact class mapping.
- [ ] Prepare a small curated validation & demo sample set (both clean and defective images).

---

## 4. Dependencies

- Internet access and Kaggle/Roboflow/public dataset availability.
- Confirmation from Developer 2 & Developer 3 on final display names for defect classes.

---

## 5. Acceptance Criteria

- [ ] Primary dataset selected, downloaded, and documented with exact source URL, license, and verified class list.
- [ ] At least one clean (`PASS`) and multiple defective (`FAIL`) sample sets are verified and ready for model evaluation.
