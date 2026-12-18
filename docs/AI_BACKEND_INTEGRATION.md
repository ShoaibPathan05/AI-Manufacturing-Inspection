# Backend ↔ AI/ML Integration Architecture

> **Owner**: Developer 1 — Shoaib Pathan  

## 1. Reuse & Single-Orchestrator Architecture

Backend reuses `backend/app/integrations/ai_model/` without duplicating orchestration logic:
1. [contracts.py](../backend/app/integrations/ai_model/contracts.py) adds `ProductInferenceContext` (`product_id`, `product_code`, `category`, `inspection_criteria`, `camera_id`).
2. [registry_bridge.py](../backend/app/integrations/ai_model/registry_bridge.py) resolves `ProductProfileContext` and queries `ai-model/manifests/` via `MultiProductModelRegistry`.
3. [known_defects.py](../backend/app/integrations/ai_model/known_defects.py) runs compatible approved YOLO `.onnx` (via `onnxruntime 1.22`) or `.pt` (if `ultralytics` installed), generates `yolo_annotated.jpg`, and persists evidence in `inspection-evidence`.
4. [anomaly.py](../backend/app/integrations/ai_model/anomaly.py) enforces strict `product_profile` + `camera_view` + `reference_profile_status == READY` isolation, executes `.npz` coreset or `.onnx` Anomalib PatchCore exports, and generates `patchcore_anomaly_map.png`.
5. [orchestrator.py](../backend/app/integrations/ai_model/orchestrator.py) passes `product_context` via signature-safe kwargs so existing protocol doubles remain compatible, enforces per-model timeouts, and keeps `known_defect.confidence` and `unknown_anomaly.anomaly_score` strictly separate.
6. [inspection_worker.py](../backend/app/workers/inspection_worker.py) loads `get_effective_rules_for_product()` (merging product `inspection_criteria.quality_rules` over factory baseline), computes pixel vs calibrated `mm2` measurements (`affected_area_mm2=None` without calibration), computes deterministic `0–100` score & `PASS`/`FAIL`/`MANUAL_REVIEW`, and stores bucket/object/checksum metadata in PostgreSQL.

## 2. Fail-Safe Rules

- Never load another product's model or another camera view's PatchCore bank.
- Never synthesize fake detections or `PASS` decisions when weights are absent.
- Missing/incompatible/failed models set `inference_status="unavailable"` (or `"failed"`) and route to `MANUAL_REVIEW`.
