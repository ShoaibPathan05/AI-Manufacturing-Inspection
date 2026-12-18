# 10 — AI / ML Model Plan

> **Owner**: Developer 1 — Shoaib Pathan (AI/ML Integration Lead; *no separate third AI/ML developer — actual model implementation/behavior requires later technical verification*)  
> **Status**: `PLANNED` (No dataset downloaded, no model trained, and no accuracy metrics verified yet)

---

## 1. Objectives

Develop a fast, reliable Computer Vision pipeline inside `ai-model/` that detects, localizes, and classifies surface defects on manufactured product images and returns structured results to the Backend API.

---

## 2. Dataset Research & Selection Plan

1. Survey public manufacturing surface-defect datasets (see [ai-ml/DATASET_RESEARCH.md](ai-ml/DATASET_RESEARCH.md)):
   - **NEU Surface Defect Database** (steel surface defects: crazing, inclusion, patches, pitted surface, rolled-in scale, scratches).
   - **GC10-DET** (metallic surface defects with bounding boxes: punching, weld line, crescent gap, water spot, oil spot, silk spot, inclusion, rolled pit, crease, waist folding).
   - **MVTec AD** (industrial anomaly detection & segmentation across multiple object/texture categories).
   - **KolektorSDD / KolektorSDD2** (surface crack/defect detection).
   - **Roboflow Universe Manufacturing Defect Datasets** (YOLO-formatted bounding-box datasets for scratches, dents, cracks, holes).
2. Verify license, class alignment, bounding-box availability, and download size before finalizing.
3. Map dataset-specific labels cleanly into our standardized defect taxonomy ([11_DEFECT_CLASSIFICATION.md](11_DEFECT_CLASSIFICATION.md)).

---

## 3. Image Preprocessing Pipeline (`PROPOSED`)

- **Decode & EXIF Fix**: Read bytes/path via Pillow/OpenCV and apply EXIF orientation correction (important for mobile/camera captures).
- **Color Normalization**: Convert BGR/RGBA/grayscale inputs consistently to 3-channel RGB.
- **Resolution Handling**: Resize/letterbox to model input size (e.g., `640×640` for YOLO-based detectors) while preserving aspect ratio and mapping predicted bounding boxes back to original image dimensions (`image_width × image_height`).
- **Validation**: Reject corrupted, empty, or non-image inputs cleanly with explicit error messages.

---

## 4. Model Selection & Training vs. Pretrained Strategy (`PROPOSED`)

Given the **24-hour hackathon** constraint:
- **Primary Approach (`PROPOSED`)**: Transfer learning / fine-tuning a lightweight object detector (such as **YOLOv8n / YOLOv8s**) on a labeled bounding-box dataset, OR integrating a verified pretrained surface-defect checkpoint if its classes match our scope.
- **Fallback / Hybrid Approach (`PROPOSED`)**: If a chosen dataset only provides image-level labels or segmentation masks without bounding boxes, extract connected-component bounding boxes from anomaly/segmentation masks or combine OpenCV contour localization with a CNN/ViT defect classifier.
- **Important**: No model architecture is locked until dataset format and local compute (CPU vs. CUDA GPU) are verified.

---

## 5. Inference, Localization & Classification Workflow

1. Load model weights once at service startup (singleton / model registry in `ai-model/`).
2. Run inference with configurable confidence threshold (`MODEL_CONFIDENCE_THRESHOLD`, e.g., `0.25`) and NMS IoU threshold.
3. Extract for every detection:
   - `defect_type` (mapped class name)
   - `confidence` (`0.0–1.0`)
   - `bbox` (`x1, y1, x2, y2` in original pixel coordinates)
   - `area_ratio` (`(box_w * box_h) / (img_w * img_h)`)
   - `severity` (`low` / `medium` / `high` derived from class + area_ratio + confidence)
4. Generate an annotated copy of the image (optional/configurable) or let Frontend/Backend draw clean overlays using returned `bbox` coordinates.

---

## 6. Model Evaluation Plan (To Be Executed Only After Training/Integration)

- Evaluate strictly on a **held-out validation/test split** never seen during training.
- Metrics to record once executed:
  - Precision, Recall, F1-score per defect class
  - `mAP@0.5` and `mAP@0.5:0.95` (for object detectors)
  - False-positive rate on clean (`PASS`) product images
  - Average inference latency (ms/image) on target demo hardware
- **Strict Rule**: Never fabricate or estimate accuracy numbers prior to running verified evaluation scripts.
