"""Resumable downloader for approved public datasets (VisA, BTAD) and Mendeley SHA-256 check."""

from __future__ import annotations

import argparse
import shutil
import subprocess
from pathlib import Path

from ai_model.datasets.prepare_approved import SHAMPOO_BOTTLE_EXPECTED_SHA256, compute_sha256_file

AI_MODEL_ROOT = Path(__file__).resolve().parents[1]

APPROVED_SOURCES = {
    "btad": {
        "filename": "btad.zip",
        "url": "https://avires.dimi.uniud.it/papers/btad/btad.zip",
        "license": "CC BY-SA 4.0",
    },
    "visa": {
        "filename": "VisA_20220922.tar",
        "url": "https://amazon-visual-anomaly.s3.us-west-2.amazonaws.com/VisA_20220922.tar",
        "license": "CC BY 4.0",
    },
}


def resume_download(url: str, target_path: Path) -> None:
    curl = shutil.which("curl") or shutil.which("curl.exe")
    if curl is None:
        raise RuntimeError("curl executable not found in PATH.")
    target_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [curl, "-C", "-", "-L", "--fail", "--retry", "5", "-o", str(target_path), url]
    subprocess.run(cmd, check=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Resume download of approved public datasets & verify archives")
    parser.add_argument("--raw-dir", type=Path, default=AI_MODEL_ROOT / "datasets" / "raw")
    parser.add_argument("--target", choices=("all", "btad", "visa"), default="all")
    args = parser.parse_args()

    raw_dir = args.raw_dir.resolve()
    raw_dir.mkdir(parents=True, exist_ok=True)

    targets = list(APPROVED_SOURCES.keys()) if args.target == "all" else [args.target]
    for key in targets:
        spec = APPROVED_SOURCES[key]
        out = raw_dir / spec["filename"]
        print(f"Resuming {key} ({spec['license']}) -> {out}")
        resume_download(spec["url"], out)
        print(f"  Completed: {out.stat().st_size} bytes, sha256={compute_sha256_file(out)}")

    shampoo = raw_dir / "plastic_shampoo_bottle.rar"
    if shampoo.is_file():
        actual = compute_sha256_file(shampoo)
        status = "MATCH" if actual == SHAMPOO_BOTTLE_EXPECTED_SHA256 else f"MISMATCH ({actual})"
        print(f"plastic_shampoo_bottle.rar SHA-256: {status}")
    else:
        print(
            "NOTE: Plastic Shampoo Bottle (CC BY 4.0) requires manual browser download from "
            "https://data.mendeley.com/datasets/kthmmbsh8t/1 (Cloudflare Turnstile gate) -> save to "
            f"{shampoo} (expected SHA-256: {SHAMPOO_BOTTLE_EXPECTED_SHA256})"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
