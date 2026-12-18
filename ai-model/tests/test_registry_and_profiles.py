"""Unit tests for multi-product profiles, defect taxonomy, and rollback-safe model registry."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import pytest

from ai_model.product_profiles import (
    INITIAL_PRODUCT_FAMILIES,
    load_product_families,
    resolve_product_profile_context,
)
from ai_model.registry import (
    InputDimensions,
    ModelManifest,
    MultiProductModelRegistry,
    compute_sha256,
)
from ai_model.taxonomy import (
    CANONICAL_DEFECT_TAXONOMY,
    map_source_label,
    validate_classes_for_product_family,
)


def test_initial_six_product_families_and_taxonomy_mappings() -> None:
    families = load_product_families()
    assert set(INITIAL_PRODUCT_FAMILIES).issubset(set(families.keys()))
    assert len(CANONICAL_DEFECT_TAXONOMY) >= 13

    assert map_source_label("NEU-DET", "scratches") == "scratch"
    assert map_source_label("DeepPCB", "short") == "solder_defect"
    assert map_source_label("AITEX", "broken_yarn") == "tear"

    warnings = validate_classes_for_product_family(
        "textile_fabric", ["tear", "solder_defect"]
    )
    assert any("solder_defect" in w for w in warnings)


def test_extensible_product_family_resolution() -> None:
    ctx = resolve_product_profile_context(
        product_id="p-custom-1",
        product_code="WAFER-900",
        category="semiconductor_wafer",
        inspection_criteria={
            "product_profile": "wafer_300mm",
            "camera_view": "top_down",
            "camera_calibration": {"calibrated": True, "mm_per_px": 0.02},
        },
    )
    assert ctx.product_family == "semiconductor_wafer"
    assert ctx.product_profile == "wafer_300mm"
    assert ctx.camera_view == "top_down"
    assert ctx.calibration_mm_per_px == pytest.approx(0.02)


def test_registry_isolation_checksum_verification_and_rollback(tmp_path: Path) -> None:
    manifests_dir = tmp_path / "manifests"
    weights_dir = tmp_path / "weights"
    pc_dir = tmp_path / "patchcore_artifacts"
    weights_dir.mkdir(parents=True)
    pc_dir.mkdir(parents=True)

    yolo_v1 = weights_dir / "metal_v1.onnx"
    yolo_v1.write_bytes(b"pipeline-test-artifact-v1")
    yolo_v2 = weights_dir / "metal_v2.onnx"
    yolo_v2.write_bytes(b"pipeline-test-artifact-v2")
    pc_prod_a = pc_dir / "prod_a.npz"
    pc_prod_a.write_bytes(b"patchcore-prod-a-bank")

    registry = MultiProductModelRegistry(manifests_dir=manifests_dir)
    now = datetime.now(timezone.utc)

    # 1. Draft manifest without validation metrics cannot be approved.
    m_v1 = ModelManifest(
        model_id="yolo-metal",
        model_version="v1.0.0",
        model_type="yolo_known_defect",
        artifact_format="onnx",
        product_families=["metal_components"],
        framework_version="onnxruntime-test",
        input_dimensions=InputDimensions(width=640, height=640),
        preprocessing_version="exif-rgb-v1",
        defect_class_mapping={"0": "scratch"},
        dataset_version="ds-v1",
        training_date=now,
        validation_metrics={},
        calibrated_thresholds={"confidence_threshold": 0.25},
        artifact_checksum=compute_sha256(yolo_v1),
        artifact_path="weights/metal_v1.onnx",
        status="draft",
    )
    registry.register_manifest(m_v1)
    with pytest.raises(ValueError, match="validation_metrics"):
        registry.approve_manifest("yolo-metal", "v1.0.0")

    # Approve v1 with validation metrics; reject overwrite of approved manifest.
    m_v1_val = m_v1.model_copy(update={"validation_metrics": {"map_50": 0.78}, "status": "validated"})
    registry.register_manifest(m_v1_val, overwrite=True)
    approved_v1 = registry.approve_manifest("yolo-metal", "v1.0.0")
    assert approved_v1.status == "approved"
    with pytest.raises(FileExistsError):
        registry.register_manifest(m_v1_val, overwrite=False)

    # Register & approve v2 + rollback back to v1 cleanly.
    m_v2 = m_v1_val.model_copy(
        update={
            "model_version": "v2.0.0",
            "artifact_path": "weights/metal_v2.onnx",
            "artifact_checksum": compute_sha256(yolo_v2),
            "validation_metrics": {"map_50": 0.84},
            "status": "approved",
        }
    )
    registry.register_manifest(m_v2)

    metal_ctx = resolve_product_profile_context(
        product_id="p-metal",
        product_code="PLATE-100",
        category="sheet_metal",
        inspection_criteria={"camera_view": "top_down"},
    )
    pcb_ctx = resolve_product_profile_context(
        product_id="p-pcb",
        product_code="PCB-900",
        category="electronics",
        inspection_criteria={"camera_view": "top_down"},
    )

    # Metal resolves v2; PCB must NOT load metal model silently.
    res_metal = registry.resolve_model(model_type="yolo_known_defect", product_context=metal_ctx)
    assert res_metal.resolved is True
    assert res_metal.manifest is not None and res_metal.manifest.model_version == "v2.0.0"

    res_pcb = registry.resolve_model(model_type="yolo_known_defect", product_context=pcb_ctx)
    assert res_pcb.resolved is False

    registry.rollback_to_version(model_id="yolo-metal", target_version="v1.0.0", reason="regression_detected")
    res_after_rb = registry.resolve_model(model_type="yolo_known_defect", product_context=metal_ctx)
    assert res_after_rb.resolved is True and res_after_rb.manifest.model_version == "v1.0.0"

    # PatchCore strict product + camera_view isolation.
    m_pc = ModelManifest(
        model_id="pc-plate-100",
        model_version="v1.0.0",
        model_type="patchcore_anomaly",
        artifact_format="patchcore_npz",
        product_families=["metal_components"],
        product_profiles=["plate-100"],
        camera_views=["top_down"],
        framework_version="multiscale-patch-statistics-coreset-v1",
        input_dimensions=InputDimensions(width=256, height=256),
        preprocessing_version="exif-rgb-v1",
        defect_class_mapping={"0": "Unknown anomaly"},
        dataset_version="ds-pc-1",
        training_date=now,
        validation_metrics={"image_auroc": 0.91},
        calibrated_thresholds={"anomaly_threshold": 0.55},
        artifact_checksum=compute_sha256(pc_prod_a),
        artifact_path="patchcore_artifacts/prod_a.npz",
        status="approved",
    )
    registry.register_manifest(m_pc)

    assert (
        registry.resolve_model(model_type="patchcore_anomaly", product_context=metal_ctx).resolved
        is True
    )
    side_view_ctx = metal_ctx.model_copy(update={"camera_view": "side_angle"})
    other_product_ctx = resolve_product_profile_context(
        product_id="p-other",
        product_code="PLATE-999",
        category="sheet_metal",
        inspection_criteria={"camera_view": "top_down"},
    )
    assert (
        registry.resolve_model(model_type="patchcore_anomaly", product_context=side_view_ctx).resolved
        is False
    )
    assert (
        registry.resolve_model(model_type="patchcore_anomaly", product_context=other_product_ctx).resolved
        is False
    )

    # Checksum tamper detection
    pc_prod_a.write_bytes(b"corrupted-bank")
    tampered = registry.resolve_model(model_type="patchcore_anomaly", product_context=metal_ctx)
    assert tampered.resolved is False
    assert tampered.reason == "artifact_checksum_mismatch"
