# Multi-Product Model Registry & Compatibility Resolution

> **Owner**: Developer 1 — Shoaib Pathan  
> **Implementation**: [src/ai_model/registry.py](../src/ai_model/registry.py) · [backend/app/integrations/ai_model/registry_bridge.py](../../backend/app/integrations/ai_model/registry_bridge.py)

---

## 1. Resolution Pipeline

```text
Inspection Request (product_id, camera_id)
  └─▶ Load Product row (product_code, category, inspection_criteria JSONB)
        └─▶ Resolve ProductProfileContext (product_family, product_profile, camera_view, mm_per_px, product quality_rules)
              ├─▶ Resolve YOLO Model (matches profile OR compatible family + camera_view; approved only; SHA-256 verified)
              └─▶ Resolve PatchCore Bank (matches EXACT product_profile/product_id + camera_view; profile status == READY; approved only; SHA-256 verified)
```

If either model fails compatibility, lacks `approved` status, fails SHA-256 integrity, or is missing on disk:
- It returns `inference_status="unavailable"` with the explicit rejection reason (e.g. `no_compatible_approved_model`, `incompatible_camera_view`, `artifact_checksum_mismatch`).
- Backend NEVER substitutes an unrelated product's model or fabricates a `PASS` decision — the quality engine assigns `MANUAL_REVIEW`.

---

## 2. Manifest Schema & Rollback Safety

Every model manifest (`ai-model/manifests/<model_id>__<model_version>.json`) tracks:
`model_id`, `model_version`, `model_type`, `artifact_format`, `product_families`, `product_profiles`, `camera_views`, `framework_version`, `input_dimensions`, `preprocessing_version`, `defect_class_mapping`, `dataset_version`, `training_date`, `validation_metrics`, `calibrated_thresholds`, `artifact_checksum` (SHA-256), `artifact_path`, `status`, `previous_version`.

- Approved manifests cannot be silently overwritten (`FileExistsError`).
- `approve_manifest()` blocks promotion if `validation_metrics` are empty or SHA-256 mismatches the artifact file.
- `rollback_to_version()` restores an earlier validated artifact non-destructively while marking the broken version `rolled_back`.
