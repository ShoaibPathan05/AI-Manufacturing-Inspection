"""CLI entrypoint for hardware preflight, dataset checks, and reproducible YOLO/PatchCore training."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from ai_model.datasets import validate_patchcore_dataset, validate_yolo_dataset
from ai_model.patchcore import build_coreset_memory_bank_from_good_images, train_anomalib_patchcore
from ai_model.yolo import inspect_training_environment, train_yolo_model


def main() -> int:
    parser = argparse.ArgumentParser(description="Manufacturing AI Training & Validation Runner")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("preflight", help="Inspect CPU, RAM, GPU/CUDA, disk, and ML package compatibility")

    val_y = sub.add_parser("validate-yolo", help="Validate a YOLO dataset manifest, boxes, and leakage")
    val_y.add_argument("--dataset-dir", type=Path, required=True)

    val_p = sub.add_parser("validate-patchcore", help="Validate product-specific PatchCore good/defect splits")
    val_p.add_argument("--dataset-dir", type=Path, required=True)

    tr_y = sub.add_parser("yolo", help="Train Ultralytics YOLO model on validated dataset")
    tr_y.add_argument("--dataset-dir", type=Path, required=True)
    tr_y.add_argument("--output-dir", type=Path, required=True)
    tr_y.add_argument("--model-id", required=True)
    tr_y.add_argument("--model-version", required=True)
    tr_y.add_argument("--epochs", type=int, default=50)
    tr_y.add_argument("--base-weights", default="yolo26s.pt")

    tr_p = sub.add_parser("patchcore", help="Train Anomalib PatchCore or NPZ coreset bank for product")
    tr_p.add_argument("--dataset-dir", type=Path, required=True)
    tr_p.add_argument("--output-dir", type=Path, required=True)
    tr_p.add_argument("--model-id", required=True)
    tr_p.add_argument("--model-version", required=True)
    tr_p.add_argument("--mode", choices=("anomalib", "coreset"), default="anomalib")

    args = parser.parse_args()
    if args.cmd == "preflight":
        print(inspect_training_environment().model_dump_json(indent=2))
        return 0
    if args.cmd == "validate-yolo":
        rep = validate_yolo_dataset(args.dataset_dir)
        print(rep.model_dump_json(indent=2))
        return 0 if rep.valid else 2
    if args.cmd == "validate-patchcore":
        rep = validate_patchcore_dataset(args.dataset_dir)
        print(rep.model_dump_json(indent=2))
        return 0 if rep.valid else 2
    if args.cmd == "yolo":
        manifest = train_yolo_model(
            dataset_dir=args.dataset_dir,
            output_dir=args.output_dir,
            model_id=args.model_id,
            model_version=args.model_version,
            epochs=args.epochs,
            base_weights=args.base_weights,
        )
        print(manifest.model_dump_json(indent=2))
        return 0
    if args.cmd == "patchcore":
        if args.mode == "anomalib":
            manifest = train_anomalib_patchcore(
                dataset_dir=args.dataset_dir,
                output_dir=args.output_dir,
                model_id=args.model_id,
                model_version=args.model_version,
            )
        else:
            manifest = build_coreset_memory_bank_from_good_images(
                dataset_dir=args.dataset_dir,
                output_dir=args.output_dir,
                model_id=args.model_id,
                model_version=args.model_version,
            )
        print(manifest.model_dump_json(indent=2))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
