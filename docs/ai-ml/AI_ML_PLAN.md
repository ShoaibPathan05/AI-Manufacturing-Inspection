# AI / ML Implementation Plan

- **Owner**: Developer 1 — Shoaib Pathan (AI/ML Integration Lead; *no separate third AI/ML developer — actual model implementation/behavior requires later technical verification*)
- **Progress Status**: `NOT STARTED` (Planning Phase)

---

## 1. Objectives

1. Identify and validate a suitable manufacturing surface-defect dataset within the first 2 hours.
2. Build a clean, deterministic image preprocessing and defect detection/localization/classification pipeline in `ai-model/`.
3. Expose a lightweight Python inference module that Backend (`backend/`, Developer 1 — Shoaib Pathan) can call seamlessly.
4. Validate detection accuracy and latency on real clean and defective product images without fabricating results.

---

## 2. Tasks

| Task ID | Description | Priority | Status |
| :--- | :--- | :--- | :--- |
| `AIML-01` | Research candidate datasets and document licensing/classes in `DATASET_RESEARCH.md` | P0 | `TODO` |
| `AIML-02` | Lock canonical defect classes and mapping table (`11_DEFECT_CLASSIFICATION.md`) | P0 | `TODO` |
| `AIML-03` | Set up Python CV environment & verify PyTorch/OpenCV/YOLO dependencies | P0 | `TODO` |
| `AIML-04` | Implement preprocessing module (EXIF fix, RGB normalization, resize/letterbox) | P0 | `TODO` |
| `AIML-05` | Train/fine-tune or integrate pretrained defect detection model | P0 | `TODO` |
| `AIML-06` | Implement `predict(image_path)` returning standardized bounding boxes, classes, confidences, and optional annotated image | P0 | `TODO` |
| `AIML-07` | Run AI test suite (`tests/ai-tests/`) and record verified evaluation metrics in `MODEL_PROGRESS.md` | P1 | `TODO` |

---

## 3. Dependencies

- Team confirmation of Python version and AI/ML stack in [../04_TECH_STACK.md](../04_TECH_STACK.md).
- Agreement on inference output JSON schema between Developer 1 (Shoaib Pathan) and Developer 2 (Frontend Developer) ([../05_SYSTEM_ARCHITECTURE.md](../05_SYSTEM_ARCHITECTURE.md), [../backend/API_INTEGRATION.md](../backend/API_INTEGRATION.md)). *(Actual model outputs remain unverified until tested.)*
- Available local/Colab compute (GPU preferred for fast fine-tuning; CPU acceptable for pretrained inference).

---

## 4. Acceptance Criteria

- [ ] Model loads reliably from `MODEL_PATH` configured in `.env`.
- [ ] Inference handles `.jpg`, `.jpeg`, `.png`, and `.webp` images of varying resolutions.
- [ ] Returned payload includes `image_width`, `image_height`, `inference_time_ms`, and `defects[]` with `defect_type`, `confidence`, `bbox`, `area_ratio`, and `severity`.
- [ ] Bounding boxes visually align with actual defect locations on inspected sample images.
- [ ] Clean (`PASS`) test samples do not trigger severe false-positive failures under default thresholds.
