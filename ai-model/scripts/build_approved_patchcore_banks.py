"""Build, calibrate, and approve product/view-isolated PatchCore memory banks from prepared approved datasets.

Uses only verified normal training images for the coreset memory bank and calibrates the anomaly
threshold on the held-out validation split before evaluating and approving on the untouched test
split. Outputs manifests under ``ai-model/manifests`` and artifacts under
``ai-model/patchcore_artifacts``.
"""

from __future__ import annotations

import argparse
import json
import time
from dataclasses import dataclass
from pathlib import Path

from ai_model.patchcore import (
    build_coreset_memory_bank_from_good_images,
    calibrate_and_evaluate_patchcore_bank,
)

AI_MODEL_ROOT = Path(__file__).resolve().parents[1]


@dataclass(frozen=True, slots=True)
class ProfileSpec:
    profile_key: str
    dataset_dirname: str
    artifact_dirname: str
    model_id: str


PROFILE_SPECS: dict[str, ProfileSpec] = {
    "visa_pcb1": ProfileSpec(
        "visa_pcb1", "visa_pcb1__top_down", "visa_pcb1", "patchcore-visa-pcb1-top-down"
    ),
    "visa_pcb2": ProfileSpec(
        "visa_pcb2", "visa_pcb2__top_down", "visa_pcb2", "patchcore-visa-pcb2-top-down"
    ),
    "visa_pcb3": ProfileSpec(
        "visa_pcb3", "visa_pcb3__top_down", "visa_pcb3", "patchcore-visa-pcb3-top-down"
    ),
    "visa_pcb4": ProfileSpec(
        "visa_pcb4", "visa_pcb4__top_down", "visa_pcb4", "patchcore-visa-pcb4-top-down"
    ),
    "visa_capsules": ProfileSpec(
        "visa_capsules",
        "visa_capsules__top_down",
        "visa_capsules",
        "patchcore-visa-capsules-top-down",
    ),
    "btad_01": ProfileSpec("btad_01", "btad_01__top_down", "btad_01", "patchcore-btad-01-top-down"),
    "btad_02": ProfileSpec("btad_02", "btad_02__top_down", "btad_02", "patchcore-btad-02-top-down"),
    "btad_03": ProfileSpec("btad_03", "btad_03__top_down", "btad_03", "patchcore-btad-03-top-down"),
}


def main() -> int:
    parser = argparse.ArgumentParser(description="Build and validate approved PatchCore memory banks")
    parser.add_argument(
        "--profiles",
        default="visa_pcb1,visa_pcb2,visa_pcb3,visa_pcb4,visa_capsules,btad_01,btad_02,btad_03",
        help="Comma-separated profile keys from: " + ", ".join(PROFILE_SPECS),
    )
    parser.add_argument("--model-version", default="v1.0.0")
    parser.add_argument("--max-train-images", type=int, default=60)
    parser.add_argument("--coreset-samples", type=int, default=512)
    parser.add_argument("--coreset-ratio", type=float, default=0.25)
    parser.add_argument("--report-out", type=Path, default=AI_MODEL_ROOT / "patchcore_build_report.json")
    parser.add_argument("--skip-build", action="store_true", help="Only calibrate existing draft manifests")
    parser.add_argument("--skip-calibrate", action="store_true", help="Only build draft manifests")
    args = parser.parse_args()

    ai_root = AI_MODEL_ROOT
    manifests_dir = ai_root / "manifests"
    backbone = ai_root / "patchcore_artifacts" / "backbones" / "wideresnet50_2_layer23.onnx"
    selected = [p.strip() for p in args.profiles.split(",") if p.strip()]
    unknown = [p for p in selected if p not in PROFILE_SPECS]
    if unknown:
        raise SystemExit(f"Unknown profile keys: {unknown}")

    report: dict[str, dict] = {}
    if args.report_out.is_file():
        try:
            report = json.loads(args.report_out.read_text(encoding="utf-8"))
        except Exception:
            report = {}

    for key in selected:
        spec = PROFILE_SPECS[key]
        dataset_dir = ai_root / "datasets" / "patchcore" / spec.dataset_dirname
        output_dir = ai_root / "patchcore_artifacts" / spec.artifact_dirname
        if not dataset_dir.is_dir():
            report[key] = {"status": "missing_prepared_dataset", "dataset_dir": str(dataset_dir)}
            print(f"[{key}] MISSING_DATASET {dataset_dir}", flush=True)
            continue

        entry: dict = {"model_id": spec.model_id, "model_version": args.model_version}
        started = time.perf_counter()
        try:
            if not args.skip_build:
                manifest = build_coreset_memory_bank_from_good_images(
                    dataset_dir=dataset_dir,
                    output_dir=output_dir,
                    model_id=spec.model_id,
                    model_version=args.model_version,
                    image_size=(224, 224),
                    coreset_ratio=args.coreset_ratio,
                    max_coreset_samples=args.coreset_samples,
                    max_train_images=args.max_train_images,
                    backbone_onnx_path=backbone if backbone.is_file() else None,
                    manifests_dir=manifests_dir,
                )
                entry["artifact_path"] = manifest.artifact_path
                entry["artifact_checksum"] = manifest.artifact_checksum
                entry["build_seconds"] = round(time.perf_counter() - started, 2)
                print(f"[{key}] BUILT {manifest.artifact_path}", flush=True)

            if not args.skip_calibrate:
                approved, metrics = calibrate_and_evaluate_patchcore_bank(
                    dataset_dir=dataset_dir,
                    model_id=spec.model_id,
                    model_version=args.model_version,
                    manifests_dir=manifests_dir,
                    ai_model_root=ai_root,
                )
                entry["status"] = approved.status
                entry["dataset_version"] = approved.dataset_version
                entry["product_families"] = approved.product_families
                entry["product_profiles"] = approved.product_profiles
                entry["camera_views"] = approved.camera_views
                entry["calibrated_thresholds"] = approved.calibrated_thresholds
                entry["validation_metrics"] = metrics
                entry["total_seconds"] = round(time.perf_counter() - started, 2)
                print(
                    f"[{key}] APPROVED threshold={metrics['calibrated_threshold']} "
                    f"test_image_auroc={metrics['image_auroc']} test_pixel_auroc={metrics['pixel_auroc']} "
                    f"secs={entry['total_seconds']}",
                    flush=True,
                )
            else:
                entry["status"] = "draft_built"
                entry["total_seconds"] = round(time.perf_counter() - started, 2)
        except Exception as exc:  # Keep processing other profiles; report exact failure.
            entry["status"] = "failed"
            entry["error"] = f"{exc.__class__.__name__}: {exc}"
            entry["total_seconds"] = round(time.perf_counter() - started, 2)
            print(f"[{key}] FAILED {entry['error']}", flush=True)
        report[key] = entry

    args.report_out.parent.mkdir(parents=True, exist_ok=True)
    args.report_out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Report written: {args.report_out}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
