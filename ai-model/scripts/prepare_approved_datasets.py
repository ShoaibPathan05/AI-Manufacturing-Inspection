"""CLI script for Phase 1 & 2 verification and preparation of the 3 approved public datasets."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

from ai_model.datasets.prepare_approved import (
    prepare_btad_dataset,
    prepare_plastic_shampoo_bottle_dataset,
    prepare_visa_dataset,
    safe_extract_archive,
)

AI_MODEL_ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser(description="Prepare approved VisA, BTAD, and Plastic Shampoo Bottle datasets")
    parser.add_argument("--raw-dir", type=Path, default=AI_MODEL_ROOT / "datasets" / "raw")
    parser.add_argument("--yolo-root", type=Path, default=AI_MODEL_ROOT / "datasets" / "yolo")
    parser.add_argument("--patchcore-root", type=Path, default=AI_MODEL_ROOT / "datasets" / "patchcore")
    parser.add_argument("--inventory-out", type=Path, default=AI_MODEL_ROOT / "manifests" / "dataset_inventory.json")
    parser.add_argument("--dataset", choices=("all", "btad", "visa", "shampoo"), default="all")
    args = parser.parse_args()

    raw_dir = args.raw_dir.resolve()
    yolo_root = args.yolo_root.resolve()
    pc_root = args.patchcore_root.resolve()
    summaries: dict[str, dict] = {}

    if args.dataset in ("all", "btad"):
        btad_dir = raw_dir / "btad_extracted"
        btad_zip = raw_dir / "btad.zip"
        if not btad_dir.is_dir() and btad_zip.is_file():
            safe_extract_archive(btad_zip, btad_dir)
        if btad_dir.is_dir():
            summaries["btad"] = asdict(
                prepare_btad_dataset(btad_root=btad_dir, patchcore_out_root=pc_root)
            )
        else:
            summaries["btad"] = {"status": "missing_raw_archive", "expected_path": str(btad_zip)}

    if args.dataset in ("all", "visa"):
        visa_dir = raw_dir / "visa_extracted"
        visa_tar = raw_dir / "VisA_20220922.tar"
        if not visa_dir.is_dir() and visa_tar.is_file():
            safe_extract_archive(visa_tar, visa_dir)
        if visa_dir.is_dir():
            summaries["visa"] = asdict(
                prepare_visa_dataset(
                    visa_root=visa_dir,
                    patchcore_out_root=pc_root,
                    yolo_out_dir=yolo_root / "visa_pcb_v1",
                )
            )
        else:
            summaries["visa"] = {"status": "missing_raw_archive", "expected_path": str(visa_tar)}

    if args.dataset in ("all", "shampoo"):
        shampoo_dir = raw_dir / "plastic_shampoo_bottle_extracted"
        shampoo_rar = raw_dir / "plastic_shampoo_bottle.rar"
        src_target = shampoo_dir if shampoo_dir.is_dir() else shampoo_rar
        if src_target.exists():
            summaries["plastic_shampoo_bottle"] = asdict(
                prepare_plastic_shampoo_bottle_dataset(
                    source_path=src_target,
                    yolo_out_dir=yolo_root / "plastic_shampoo_bottle_v1",
                )
            )
        else:
            summaries["plastic_shampoo_bottle"] = {
                "status": "blocked_cloudflare_manual_download",
                "expected_path": str(shampoo_rar),
                "manual_url": "https://data.mendeley.com/datasets/kthmmbsh8t/1",
                "expected_sha256": "530f60bbc145c839b143542ec3793024792393067c87879d52e8f9c769f18506",
            }

    args.inventory_out.parent.mkdir(parents=True, exist_ok=True)
    args.inventory_out.write_text(json.dumps(summaries, indent=2), encoding="utf-8")
    print(json.dumps(summaries, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
