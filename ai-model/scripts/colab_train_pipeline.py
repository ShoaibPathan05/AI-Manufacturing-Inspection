"""Google Colab / Free T4 GPU reproducible training & packaging entrypoint.

Executes Phases 1-4 cleanly on CUDA GPU (or CPU when exporting WideResNet50-2 ONNX):
1. Verifies/prepares approved VisA (CC BY 4.0), BTAD (CC BY-SA 4.0), and optional uploaded
   Plastic Shampoo Bottle Dataset (CC BY 4.0, SHA-256 verified).
2. Fine-tunes pretrained `yolo26s.pt` on eligible bounding-box sets, evaluates on held-out
   `test/` splits, exports NMS-free `[1, 300, 6]` ONNX graphs, and registers approved manifests.
3. Exports pretrained `WideResNet50-2` layer2+layer3 ONNX backbone, builds isolated per-product
   PatchCore coreset memory banks strictly from `train/good/`, calibrates thresholds strictly on
   `validation/`, evaluates on untouched `test/` (Image AUROC, Pixel AUROC, PRO@0.30), and
   packages `ai_model_trained_bundle.zip` for drop-in use into local `ai-model/`.
"""

from __future__ import annotations

import argparse
import json
import shutil
import zipfile
from pathlib import Path
from typing import Any

import yaml

from ai_model.datasets.prepare_approved import (
    prepare_btad_dataset,
    prepare_plastic_shampoo_bottle_dataset,
    prepare_visa_dataset,
    safe_extract_archive,
)
from ai_model.patchcore.backbone_onnx import export_wideresnet50_2_patchcore_onnx
from ai_model.patchcore.memory_bank import (
    build_coreset_memory_bank_from_good_images,
    calibrate_and_evaluate_patchcore_bank,
)
from ai_model.yolo.trainer import evaluate_and_approve_yolo_onnx, train_yolo_model

AI_MODEL_ROOT = Path(__file__).resolve().parents[1]


def run_yolo26s_training_and_eval(
    *,
    dataset_dir: Path,
    output_dir: Path,
    model_id: str,
    model_version: str,
    train_cfg_path: Path | None = None,
    manifests_dir: Path | None = None,
    epochs_override: int | None = None,
) -> dict[str, Any]:
    """Fine-tune pretrained yolo26s.pt from config, export best.onnx, evaluate held-out test set & approve."""
    cfg_file = train_cfg_path or (AI_MODEL_ROOT / "configs" / "yolo26s_train.yaml")
    train_cfg = yaml.safe_load(cfg_file.read_text(encoding="utf-8")) if cfg_file.is_file() else {}
    t_sec = train_cfg.get("training", {})
    m_sec = train_cfg.get("model", {})
    v_sec = train_cfg.get("validation", {})

    base_weights = str(m_sec.get("base_weights", "yolo26s.pt"))
    epochs = int(epochs_override or t_sec.get("epochs", 50))
    imgsz = int(t_sec.get("imgsz", 640))
    batch_size = int(t_sec.get("batch", 16))
    seed = int(t_sec.get("seed", 42))
    conf_thresh = float(v_sec.get("conf", 0.25))

    train_yolo_model(
        dataset_dir=dataset_dir,
        output_dir=output_dir,
        model_id=model_id,
        model_version=model_version,
        base_weights=base_weights,
        epochs=epochs,
        imgsz=imgsz,
        batch_size=batch_size,
        seed=seed,
        export_onnx=True,
        manifests_dir=manifests_dir,
    )
    approved, metrics = evaluate_and_approve_yolo_onnx(
        dataset_dir=dataset_dir,
        model_id=model_id,
        model_version=model_version,
        confidence_threshold=conf_thresh,
        manifests_dir=manifests_dir,
    )
    return {"manifest": approved.model_dump(mode="json"), "test_metrics": metrics}


def build_all_wideresnet_patchcore_banks(
    *,
    patchcore_root: Path,
    artifacts_root: Path,
    backbone_onnx_path: Path,
    manifests_dir: Path,
    model_version: str = "v1.0.0",
) -> dict[str, Any]:
    """Build, validate, test-evaluate, and approve isolated WideResNet50-2 banks per prepared profile."""
    results: dict[str, Any] = {}
    for ds_dir in sorted(patchcore_root.iterdir()):
        if not ds_dir.is_dir() or not (ds_dir / "dataset_manifest.json").is_file():
            continue
        profile_key = ds_dir.name
        model_id = f"patchcore-{profile_key}"
        out_dir = artifacts_root / profile_key / model_version
        build_coreset_memory_bank_from_good_images(
            dataset_dir=ds_dir,
            output_dir=out_dir,
            model_id=model_id,
            model_version=model_version,
            image_size=(224, 224),
            patch_grid=28,
            coreset_ratio=0.10,
            max_coreset_samples=2048,
            backbone_onnx_path=backbone_onnx_path,
            manifests_dir=manifests_dir,
        )
        approved, metrics = calibrate_and_evaluate_patchcore_bank(
            dataset_dir=ds_dir,
            model_id=model_id,
            model_version=model_version,
            manifests_dir=manifests_dir,
            ai_model_root=artifacts_root.parent,
        )
        results[profile_key] = {
            "model_id": approved.model_id,
            "model_version": approved.model_version,
            "checksum": approved.artifact_checksum,
            "metrics": metrics,
        }
    return results


def package_trained_bundle(ai_model_root: Path, bundle_zip_path: Path) -> Path:
    """Create drop-in zip archive containing weights/, patchcore_artifacts/, and approved manifests/."""
    bundle_zip_path = Path(bundle_zip_path).resolve()
    bundle_zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(bundle_zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for sub in ("weights", "patchcore_artifacts", "manifests"):
            sub_dir = (ai_model_root / sub).resolve()
            if not sub_dir.is_dir():
                continue
            for item in sorted(sub_dir.rglob("*")):
                if item.is_file() and item.name != ".gitkeep" and not item.name.endswith("dataset_inventory.json"):
                    zf.write(item, arcname=item.relative_to(ai_model_root).as_posix())
    return bundle_zip_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Colab GPU Training Orchestrator for YOLO26s & WideResNet50-2 PatchCore")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("export-wrn-onnx", help="Export frozen WideResNet50-2 layer2+layer3 ONNX backbone")

    yolo_p = sub.add_parser("train-yolo26s", help="Fine-tune YOLO26s, export ONNX, evaluate test split & approve")
    yolo_p.add_argument("--dataset-dir", type=Path, required=True)
    yolo_p.add_argument("--output-dir", type=Path, required=True)
    yolo_p.add_argument("--model-id", required=True)
    yolo_p.add_argument("--model-version", default="v1.0.0")
    yolo_p.add_argument("--epochs", type=int, default=None)

    pc_p = sub.add_parser("build-patchcore-all", help="Build & evaluate WideResNet50-2 PatchCore banks for all prepared profiles")
    pc_p.add_argument("--patchcore-root", type=Path, default=AI_MODEL_ROOT / "datasets" / "patchcore")
    pc_p.add_argument("--artifacts-root", type=Path, default=AI_MODEL_ROOT / "patchcore_artifacts")
    pc_p.add_argument("--backbone-onnx", type=Path, default=AI_MODEL_ROOT / "weights" / "patchcore" / "wideresnet50_2_layer23.onnx")
    pc_p.add_argument("--manifests-dir", type=Path, default=AI_MODEL_ROOT / "manifests")
    pc_p.add_argument("--model-version", default="v1.0.0")

    pkg_p = sub.add_parser("bundle", help="Zip trained weights, PatchCore banks & manifests for local repo drop-in")
    pkg_p.add_argument("--output-zip", type=Path, default=AI_MODEL_ROOT / "ai_model_trained_bundle.zip")

    args = parser.parse_args()
    if args.cmd == "export-wrn-onnx":
        out_path = AI_MODEL_ROOT / "weights" / "patchcore" / "wideresnet50_2_layer23.onnx"
        path, sha = export_wideresnet50_2_patchcore_onnx(out_path)
        print(json.dumps({"backbone_onnx": str(path), "sha256": sha}, indent=2))
        return 0
    if args.cmd == "train-yolo26s":
        rep = run_yolo26s_training_and_eval(
            dataset_dir=args.dataset_dir,
            output_dir=args.output_dir,
            model_id=args.model_id,
            model_version=args.model_version,
            epochs_override=args.epochs,
        )
        print(json.dumps(rep, indent=2))
        return 0
    if args.cmd == "build-patchcore-all":
        rep = build_all_wideresnet_patchcore_banks(
            patchcore_root=args.patchcore_root,
            artifacts_root=args.artifacts_root,
            backbone_onnx_path=args.backbone_onnx,
            manifests_dir=args.manifests_dir,
            model_version=args.model_version,
        )
        print(json.dumps(rep, indent=2))
        return 0
    if args.cmd == "bundle":
        out = package_trained_bundle(AI_MODEL_ROOT, args.output_zip)
        print(json.dumps({"bundle_zip": str(out), "size_bytes": out.stat().st_size}, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
