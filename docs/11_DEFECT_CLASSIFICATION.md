# 11 — Defect Classification & Localization Specification

> **Owner**: Developer 1 — Shoaib Pathan (AI/ML Integration Lead; *actual defect taxonomy & model behavior require later technical verification*)  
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

> **IMPORTANT**: The actual defect classes supported at runtime depend strictly on the **final selected dataset and trained/pretrained model** *(requiring later technical verification)*. If a dataset uses different native class names (e.g., `crazing`, `pitted_surface`, `inclusion`), Developer 1 (Shoaib Pathan) will coordinate an explicit mapping table in `ai-model/` / `backend/app/integrations/ai_model/` and align Frontend (`Developer 2`) label badges accordingly.

---

## 2. Detection & Localization Requirements

1. **Detection**: Distinguish defective products from defect-free (`PASS`) products without excessive false alarms on lighting glare or normal surface texture.
2. **Localization**: Return tight bounding boxes `[x1, y1, x2, y2]` in original image pixel space (with `image_width` and `image_height` included) so both Backend annotation rendering and Frontend Canvas/SVG overlays align accurately.
3. **Multi-Defect Support**: Handle multiple defects of the same or different classes in a single product image.
4. **Confidence Filtering**: Filter noisy low-confidence predictions via a configurable threshold (`MODEL_CONFIDENCE_THRESHOLD`).

---

## 3. Severity Mapping Rules (`PROPOSED`)

To help the Quality Score engine (`backend/`, Developer 1 — Shoaib Pathan) assign consistent penalties:
- **`high`**: Any `crack` or `hole` detection, OR any defect covering `area_ratio >= 0.05` (5% of image area).
- **`medium`**: `scratch` or `dent` with moderate area (`0.005 <= area_ratio < 0.05`) and high confidence (`>= 0.50`).
- **`low`**: Small/minor surface anomalies (`area_ratio < 0.005`) or `other` surface blemishes with lower severity impact.

*(Thresholds are `PROPOSED` and should be calibrated using real validation images in Phase 4/5.)*
