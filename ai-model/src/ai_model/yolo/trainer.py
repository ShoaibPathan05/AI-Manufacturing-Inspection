"""Reproducible YOLO training & artifact packaging (gated by dataset & hardware checks)."""

from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

from ai_model.datasets.yolo_validator import YoloDatasetManifest, validate_yolo_dataset
from ai_model.registry import (
    InputDimensions,
    ModelManifest,
    MultiProductModelRegistry,
    compute_sha256,
)
from ai_model.yolo.hardware import inspect_training_environment


def train_yolo_model(
    *,
    dataset_dir: Path,
    output_dir: Path,
    model_id: str,
    model_version: str,
    base_weights: str = "yolo26s.pt",
    epochs: int = 50,
    imgsz: int = 640,
    batch_size: int = 16,
    seed: int = 42,
    export_onnx: bool = True,
    manifests_dir: Path | None = None,
) -> ModelManifest:
    """Validate dataset, verify ultralytics/PyTorch availability, train YOLO, and register draft manifest.

    Never auto-approves a trained model; validation metrics must be verified separately.
    """
    validation = validate_yolo_dataset(dataset_dir)
    if not validation.valid:
        raise ValueError(
            "Dataset failed pre-training validation checks: " + "; ".join(validation.errors[:5])
        )

    hw = inspect_training_environment(output_dir.parent)
    if not hw.installed_packages.get("ultralytics") or not hw.installed_packages.get("torch"):
        raise RuntimeError(
            "Cannot execute YOLO training: 'torch' and 'ultralytics' are not installed locally. "
            f"Hardware summary: cuda={hw.cuda_available}, ram_avail_gb={hw.ram_available_gb}. "
            "Install training deps in isolated ai-model/.venv or run ai-model/scripts/cloud_gpu_train.py on GPU."
        )

    from ultralytics import YOLO  # type: ignore[import-not-found]

    manifest_meta = YoloDatasetManifest.model_validate_json(
        (dataset_dir / "dataset_manifest.json").read_text(encoding="utf-8")
    )

    run_dir = output_dir.resolve()
    run_dir.mkdir(parents=True, exist_ok=True)
    train_config = {
        "data": str((dataset_dir / "data.yaml").resolve()),
        "base_weights": base_weights,
        "epochs": epochs,
        "imgsz": imgsz,
        "batch": batch_size,
        "seed": seed,
        "device": hw.recommended_device,
        "deterministic": True,
    }
    (run_dir / "training_config.yaml").write_text(yaml.safe_dump(train_config), encoding="utf-8")
    (run_dir / "class_mapping.json").write_text(
        json.dumps(manifest_meta.defect_classes, indent=2), encoding="utf-8"
    )

    model = YOLO(base_weights)
    results = model.train(
        data=train_config["data"],
        epochs=epochs,
        imgsz=imgsz,
        batch=batch_size,
        seed=seed,
        device=hw.recommended_device,
        deterministic=True,
        project=str(run_dir),
        name="ultralytics_run",
        exist_ok=True,
    )

    weights_dir = run_dir / "ultralytics_run" / "weights"
    best_pt = weights_dir / "best.pt"
    last_pt = weights_dir / "last.pt"
    if best_pt.is_file():
        shutil.copy2(best_pt, run_dir / "best.pt")
    if last_pt.is_file():
        shutil.copy2(last_pt, run_dir / "last.pt")

    chosen_artifact = run_dir / "best.pt"
    artifact_format = "ultralytics_pt"
    if export_onnx and (run_dir / "best.pt").is_file():
        exported = Path(YOLO(str(run_dir / "best.pt")).export(format="onnx", imgsz=imgsz, simplify=True))
        if exported.is_file():
            target_onnx = run_dir / "best.onnx"
            shutil.copy2(exported, target_onnx)
            chosen_artifact = target_onnx
            artifact_format = "onnx"

    if not chosen_artifact.is_file():
        raise RuntimeError(f"Training completed without producing expected artifact at {chosen_artifact}")

    log_summary = {
        "results_dict": getattr(results, "results_dict", {}),
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
    }
    (run_dir / "training_log.json").write_text(json.dumps(log_summary, indent=2), encoding="utf-8")

    registry = MultiProductModelRegistry(manifests_dir=manifests_dir)
    ai_root = registry.manifests_dir.parent
    try:
        rel_artifact = chosen_artifact.relative_to(ai_root).as_posix()
    except ValueError:
        rel_artifact = str(chosen_artifact)

    model_manifest = ModelManifest(
        model_id=model_id,
        model_version=model_version,
        model_type="yolo_known_defect",
        artifact_format=artifact_format,  # type: ignore[arg-type]
        product_families=[manifest_meta.product_family],
        product_profiles=manifest_meta.product_profiles,
        camera_views=[],
        framework_version=f"ultralytics-{hw.installed_packages['ultralytics']}:yolo26s",
        input_dimensions=InputDimensions(width=imgsz, height=imgsz),
        preprocessing_version="exif-rgb-v1",
        defect_class_mapping=manifest_meta.defect_classes,
        dataset_version=manifest_meta.dataset_version,
        training_date=datetime.now(timezone.utc),
        validation_metrics={},  # Explicitly empty until evaluate_yolo_predictions on held-out val/test!
        calibrated_thresholds={"confidence_threshold": 0.25, "iou_threshold": 0.50},
        artifact_checksum=compute_sha256(chosen_artifact),
        artifact_path=rel_artifact,
        status="draft",
        notes=f"Trained from {base_weights} on {manifest_meta.dataset_id}; pending independent test validation before approval.",
    )
    registry.register_manifest(model_manifest, overwrite=True)
    return model_manifest


def evaluate_and_approve_yolo_onnx(
    *,
    dataset_dir: Path,
    model_id: str,
    model_version: str,
    confidence_threshold: float = 0.25,
    manifests_dir: Path | None = None,
) -> tuple[ModelManifest, dict[str, Any]]:
    """Run exported ONNX YOLO26s on untouched test split, record real metrics, and approve."""
    from PIL import Image, ImageOps
    import numpy as np
    from ai_model.datasets.yolo_validator import IMAGE_EXTENSIONS
    from ai_model.yolo.evaluator import GroundTruthBox, ImageEvalSample, evaluate_yolo_predictions
    from ai_model.yolo.onnx_runner import OnnxYoloDetector

    registry = MultiProductModelRegistry(manifests_dir=manifests_dir)
    target = next(
        (m for m in registry.list_manifests() if m.model_id == model_id and m.model_version == model_version),
        None,
    )
    if target is None:
        raise FileNotFoundError(f"YOLO manifest {model_id}:{model_version} not found.")
    artifact = registry.resolve_artifact_path(target)
    if target.artifact_format != "onnx":
        raise ValueError(f"Expected onnx artifact format for CPU test evaluation, got {target.artifact_format}")

    manifest_meta = YoloDatasetManifest.model_validate_json(
        (Path(dataset_dir) / "dataset_manifest.json").read_text(encoding="utf-8")
    )
    detector = OnnxYoloDetector(
        artifact,
        class_mapping=target.defect_class_mapping,
        input_size=(target.input_dimensions.width, target.input_dimensions.height),
        iou_threshold=float(target.calibrated_thresholds.get("iou_threshold", 0.50)),
    )

    test_img_dir = Path(dataset_dir) / "images" / "test"
    test_lbl_dir = Path(dataset_dir) / "labels" / "test"
    samples: list[ImageEvalSample] = []
    for img_path in sorted(p for p in test_img_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS):
        with Image.open(img_path) as im:
            rgb = np.asarray(ImageOps.exif_transpose(im).convert("RGB"), dtype=np.uint8)
        out = detector.predict(rgb, confidence_threshold=confidence_threshold)

        lbl_path = test_lbl_dir / img_path.relative_to(test_img_dir).with_suffix(".txt")
        gts: list[GroundTruthBox] = []
        if lbl_path.is_file():
            for raw_line in lbl_path.read_text(encoding="utf-8").splitlines():
                parts = raw_line.strip().split()
                if len(parts) != 5:
                    continue
                cid = int(parts[0])
                xc, yc, bw, bh = map(float, parts[1:])
                gts.append(
                    GroundTruthBox(
                        class_id=cid,
                        defect_type=manifest_meta.defect_classes.get(cid, f"class_{cid}"),
                        x=max(0.0, xc - bw / 2.0),
                        y=max(0.0, yc - bh / 2.0),
                        width=bw,
                        height=bh,
                    )
                )
        samples.append(
            ImageEvalSample(
                image_id=img_path.name,
                product_family=manifest_meta.product_family,
                ground_truth=gts,
                predictions=out.detections,
                latency_ms=out.duration_ms,
            )
        )

    rep = evaluate_yolo_predictions(samples)
    metrics = rep.model_dump(mode="json")
    validated = target.model_copy(
        update={
            "validation_metrics": metrics,
            "calibrated_thresholds": {"confidence_threshold": confidence_threshold, "iou_threshold": 0.50},
            "status": "validated",
        }
    )
    registry.register_manifest(validated, overwrite=True)
    approved = registry.approve_manifest(model_id, model_version)
    return approved, metrics


def render_cloud_gpu_training_instructions() -> dict[str, Any]:
    """Return exact reproducible Colab/Kaggle GPU commands and artifact transfer checklist."""
    return {
        "target_environment": "Google Colab / Kaggle NVIDIA T4 GPU (Free Tier, Python 3.11)",
        "notebook_path": "ai-model/notebooks/YOLO26s_and_PatchCore_Colab_GPU.ipynb",
        "install_commands": [
            "pip install -U ultralytics>=8.3.0 onnx>=1.16.0 onnxruntime>=1.20.0 anomalib>=1.1.0 pydantic>=2.10.0 PyYAML>=6.0",
        ],
        "yolo_train_command": (
            "python -m ai_model.scripts.cloud_gpu_train yolo "
            "--dataset-dir ai-model/datasets/yolo/<dataset_version> "
            "--output-dir ai-model/weights/<product_family>/<version> "
            "--model-id yolo26s-<family> --model-version <version> --base-weights yolo26s.pt --epochs 50"
        ),
        "transfer_steps": [
            "1. Copy best.onnx (and best.pt), training_config.yaml, class_mapping.json, evaluation_report.json to ai-model/weights/<family>/<version>/",
            "2. Copy generated manifest JSON to ai-model/manifests/<model_id>__<version>.json",
            "3. Verify artifact SHA-256 checksum matches manifest before running backend approve_manifest().",
        ],
    }
