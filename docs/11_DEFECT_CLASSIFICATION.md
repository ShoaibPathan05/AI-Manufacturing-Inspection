# 11 — Defect Classification & Localization Specification

> **Owner**: Developer 1 (Backend Developer 1 — AI/ML & Computer Vision)  
> **Status**: `PROPOSED` Taxonomy

---

## 1. Intended Defect Categories

Our system targets common surface and structural manufacturing defects:

| Canonical Class Key | Display Name | Visual Characteristics | Typical Severity Weight (`PROPOSED`) |
| :--- | :--- | :--- | :--- |
| `scratch` | **Scratch** | Elongated linear abrasion, score mark, or tool scuff on surface | Medium |
| `crack` | **Crack** | Sharp jagged fracture, split, or structural fissure | High (Critical) |
| `dent` | **Dent** | Localized depression, ding, or surface deformation | Medium |
| `hole` | **Hole / Pinhole** | Unintended puncture, void, perforation, or deep pit | High (Critical) |
| `other` | **Other Surface Defect** | Stains, burrs, patches, corrosion, or surface anomalies not in the primary 4 classes | Low–Medium |

> **IMPORTANT**: The actual defect classes supported at runtime depend strictly on the **final selected dataset and trained/pretrained model**. If a dataset uses different native class names (e.g., `crazing`, `pitted_surface`, `inclusion`), Developer 1 will maintain an explicit mapping table in `ai-model/` and update this document and Frontend label badges accordingly.

---

## 2. Detection & Localization Requirements

1. **Detection**: Distinguish defective products from defect-free (`PASS`) products without excessive false alarms on lighting glare or normal surface texture.
2. **Localization**: Return tight bounding boxes `[x1, y1, x2, y2]` in original image pixel space (with `image_width` and `image_height` included) so both Backend annotation rendering and Frontend Canvas/SVG overlays align accurately.
3. **Multi-Defect Support**: Handle multiple defects of the same or different classes in a single product image.
4. **Confidence Filtering**: Filter noisy low-confidence predictions via a configurable threshold (`MODEL_CONFIDENCE_THRESHOLD`).

---

## 3. Severity Mapping Rules (`PROPOSED`)

To help Developer 2's Quality Score engine (`08_DATABASE_DESIGN.md` / `05_SYSTEM_ARCHITECTURE.md`) assign consistent penalties:
- **`high`**: Any `crack` or `hole` detection, OR any defect covering `area_ratio >= 0.05` (5% of image area).
- **`medium`**: `scratch` or `dent` with moderate area (`0.005 <= area_ratio < 0.05`) and high confidence (`>= 0.50`).
- **`low`**: Small/minor surface anomalies (`area_ratio < 0.005`) or `other` surface blemishes with lower severity impact.

*(Thresholds are `PROPOSED` and should be calibrated using real validation images in Phase 4/5.)*
