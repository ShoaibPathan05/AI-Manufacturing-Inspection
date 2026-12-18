# 13 — Testing Plan & Verification Checklists

> **Ownership**: Shared (`Developer 1`: AI tests, `Developer 2`: Backend tests, `Developer 3`: Frontend tests, All: E2E)  
> **Rule**: Never check off a test or report it as passing unless it was actually executed after the final edit and observed to pass.

---

## 1. AI / ML Testing (`tests/ai-tests/` — Developer 1)

- [ ] Model loads cleanly from configured `MODEL_PATH` without runtime errors.
- [ ] Preprocessing handles `.jpg`, `.png`, `.webp`, grayscale, RGBA, and EXIF-rotated images.
- [ ] Corrupted/invalid image input raises a controlled error instead of crashing the process.
- [ ] Clean/defect-free sample image returns `defects: []` (or zero defects above confidence threshold).
- [ ] Defective sample images return valid `defect_type`, `confidence` in `[0, 1]`, and `bbox` within `[0, image_width]` / `[0, image_height]`.
- [ ] Inference output strictly matches the agreed JSON contract (`docs/05_SYSTEM_ARCHITECTURE.md`).
- [ ] Inference latency measured and recorded on demo hardware.

---

## 2. Backend Testing (`tests/backend-tests/` — Developer 2)

- [ ] `GET /api/health` returns `200 OK` with DB and AI model status.
- [ ] `POST /api/inspect` rejects non-image files (`400`) and oversized uploads (`413`).
- [ ] `POST /api/inspect` accepts valid image upload, persists DB records (`products`, `inspections`, `defect_results`, `inspection_reports`), and returns `200`/`201`.
- [ ] Quality Score calculation stays strictly bounded in `[0, 100]` for zero defects, single defects, and many defects.
- [ ] `PASS`/`FAIL` decision matches threshold and critical-defect rules.
- [ ] `GET /api/inspections` supports filtering (`status`, `defect_type`, `search`) and pagination.
- [ ] `GET /api/inspections/{id}` and `GET /api/reports/{inspection_id}` return `404` for unknown IDs.
- [ ] Report download/export endpoint generates readable output without path traversal issues.

---

## 3. Frontend Testing (`tests/frontend-tests/` — Developer 3)

- [ ] Dashboard loads KPIs and recent inspections cleanly (including empty-state UI when DB has 0 records).
- [ ] Image Upload accepts valid images, displays preview, and blocks invalid file types/oversized files with clear feedback.
- [ ] Camera Capture opens webcam stream, captures snapshot, and handles denied/missing camera permissions gracefully.
- [ ] Processing spinner renders during inspection submission and recovers cleanly on API errors.
- [ ] Results screen accurately aligns bounding-box overlays across desktop and smaller viewports (responsive scaling check).
- [ ] Quality Score (`0–100`) and `PASS`/`FAIL` badge render accurately.
- [ ] Inspection History filters update table results properly.
- [ ] Inspection Report page renders cleanly and Print/Download works without broken images.

---

## 4. API Integration Testing (`Developer 2 + Developer 3 + Developer 1`)

- [ ] CORS allows Frontend dev origin (`http://localhost:5173` / `:3000`) to call Backend APIs.
- [ ] Multipart form field names match between Frontend `FormData` and Backend endpoint parameters.
- [ ] Image URLs returned by Backend (`original_image_url`, `annotated_image_url`) resolve in browser `<img>` tags.
- [ ] Defect class keys returned by AI model match Backend severity table and Frontend color/label map.

---

## 5. End-to-End (E2E) Testing (`All 3 Developers`)

- [ ] **E2E-01 (Clean Product Upload)**: Upload defect-free image → AI detects 0 defects → Score high (`PASS`) → Saved in history → Report viewable.
- [ ] **E2E-02 (Defective Product Upload)**: Upload scratched/cracked/dented image → AI detects & highlights defects → Score reduced (`FAIL`) → Saved in history → Report viewable.
- [ ] **E2E-03 (Camera Capture Flow)**: Capture image from live camera → Inspect → Results + Score + PASS/FAIL + Report verified.
