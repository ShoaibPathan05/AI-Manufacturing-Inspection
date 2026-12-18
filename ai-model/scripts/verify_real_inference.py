"""Real CPU inference verification across verified YOLO26s and approved PatchCore artifacts.

Runs on actual local public-dataset images and writes observed evidence JSON. This script
never trains models, never relabels YOLO COCO classes as defect classes, and never invents
metrics: every value recorded comes directly from executed inference on disk artifacts.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageOps

AI_MODEL_ROOT = Path(__file__).resolve().parents[1]
SRC_ROOT = AI_MODEL_ROOT / "src"
if str(SRC_ROOT) not in sys.path:
    sys.path.insert(0, str(SRC_ROOT))


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _first_image(directory: Path) -> Path | None:
    if not directory.is_dir():
        return None
    for path in sorted(directory.rglob("*")):
        if path.is_file() and path.suffix.lower() in {".jpg", ".jpeg", ".png", ".bmp", ".webp"}:
            return path
    return None


def _load_rgb(path: Path) -> np.ndarray:
    with Image.open(path) as img:
        return np.asarray(ImageOps.exif_transpose(img).convert("RGB"), dtype=np.uint8)


def _det_to_dict(det: Any) -> dict[str, Any]:
    return {
        "class_id": int(det.class_id),
        "label": str(det.defect_type),
        "confidence": round(float(det.confidence), 6),
        "bbox_xywh_norm": [
            round(float(det.x), 6),
            round(float(det.y), 6),
            round(float(det.width), 6),
            round(float(det.height), 6),
        ],
    }


def verify_yolo(ai_root: Path, sample_path: Path, rgb: np.ndarray) -> dict[str, Any]:
    from ai_model.yolo.onnx_runner import OnnxYoloDetector

    pt_path = ai_root / "weights" / "pretrained" / "yolo26s.pt"
    onnx_path = ai_root / "weights" / "pretrained" / "yolo26s.onnx"
    result: dict[str, Any] = {
        "sample_image": str(sample_path),
        "image_dimensions": {"width": int(rgb.shape[1]), "height": int(rgb.shape[0])},
        "artifact_role": "pretrained general object detector (COCO 80 classes); NOT a defect model",
    }
    if not pt_path.is_file():
        result["pt"] = {"status": "missing", "path": str(pt_path)}
        return result

    result["pt"] = {
        "path": str(pt_path),
        "bytes": pt_path.stat().st_size,
        "sha256": _sha256_file(pt_path),
        "expected_sha256": "646f8bc3fe0a656803d95c294f7852321748cb29d13466a1af8862e2db384a1b",
    }

    from ultralytics import YOLO  # type: ignore[import-not-found]

    started = time.perf_counter()
    model = YOLO(str(pt_path))
    names = {int(k): str(v) for k, v in (getattr(model, "names", {}) or {}).items()}
    pt_results = model.predict(
        source=Image.fromarray(rgb, mode="RGB"),
        conf=0.25,
        device="cpu",
        verbose=False,
    )
    pt_elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
    boxes = getattr(pt_results[0], "boxes", None) if pt_results else None
    pt_dets: list[dict[str, Any]] = []
    if boxes is not None and len(boxes) > 0:
        for coords, conf, cls_idx in zip(boxes.xyxyn.tolist(), boxes.conf.tolist(), boxes.cls.tolist()):
            x1, y1, x2, y2 = [max(0.0, min(1.0, float(v))) for v in coords]
            if x2 - x1 <= 0.0 or y2 - y1 <= 0.0:
                continue
            pt_dets.append(
                {
                    "class_id": int(cls_idx),
                    "label": names.get(int(cls_idx), f"class_{int(cls_idx)}"),
                    "confidence": round(float(conf), 6),
                    "bbox_xywh_norm": [
                        round(x1, 6),
                        round(y1, 6),
                        round(x2 - x1, 6),
                        round(y2 - y1, 6),
                    ],
                }
            )
    result["pt"].update(
        {
            "status": "loaded_and_inference_ran",
            "task": str(getattr(model, "task", "")),
            "num_classes": len(names),
            "class_names_sample": [names[i] for i in sorted(names)[:10]],
            "all_80_coco_classes": len(names) == 80,
            "inference_ms_including_load": pt_elapsed_ms,
            "detections_at_conf_0_25": len(pt_dets),
            "top_detections": sorted(pt_dets, key=lambda d: -d["confidence"])[:5],
        }
    )

    if not onnx_path.is_file():
        result["onnx"] = {"status": "missing", "path": str(onnx_path)}
        return result

    result["onnx"] = {
        "path": str(onnx_path),
        "bytes": onnx_path.stat().st_size,
        "sha256": _sha256_file(onnx_path),
        "expected_sha256": "2143e3c6f9fabe263ab80d165d9eafcd77393f1650769213561b96f4cc3ea92e",
    }
    detector = OnnxYoloDetector(onnx_path, class_mapping=names, iou_threshold=0.50)
    onnx_out = detector.predict(rgb, confidence_threshold=0.25)
    onnx_dets = sorted((_det_to_dict(d) for d in onnx_out.detections), key=lambda d: -d["confidence"])
    result["onnx"].update(
        {
            "status": "loaded_and_inference_ran",
            "inference_ms": onnx_out.duration_ms,
            "detections_at_conf_0_25": len(onnx_dets),
            "top_detections": onnx_dets[:5],
        }
    )

    top_pt = sorted(pt_dets, key=lambda d: -d["confidence"])[:1]
    top_onx = onnx_dets[:1]
    if top_pt and top_onx:
        a, b = top_pt[0], top_onx[0]
        ax, ay, aw, ah = a["bbox_xywh_norm"]
        bx, by, bw, bh = b["bbox_xywh_norm"]
        inter_w = max(0.0, min(ax + aw, bx + bw) - max(ax, bx))
        inter_h = max(0.0, min(ay + ah, by + bh) - max(ay, by))
        inter = inter_w * inter_h
        union = aw * ah + bw * bh - inter
        result["pt_vs_onnx_top1"] = {
            "pt_label": a["label"],
            "onnx_label": b["label"],
            "pt_confidence": a["confidence"],
            "onnx_confidence": b["confidence"],
            "confidence_abs_diff": round(abs(a["confidence"] - b["confidence"]), 6),
            "bbox_iou": round(inter / union, 6) if union > 0 else None,
            "labels_match": a["label"] == b["label"],
        }
    elif not top_pt and not top_onx:
        result["pt_vs_onnx_top1"] = {"both_empty": True}
    return result


def verify_wideresnet(ai_root: Path, sample_path: Path, rgb: np.ndarray) -> dict[str, Any]:
    from ai_model.patchcore.backbone_onnx import WideResNetOnnxFeatureExtractor

    backbone = ai_root / "patchcore_artifacts" / "backbones" / "wideresnet50_2_layer23.onnx"
    if not backbone.is_file():
        return {"status": "missing", "path": str(backbone)}
    started = time.perf_counter()
    extractor = WideResNetOnnxFeatureExtractor(backbone)
    feats = extractor.extract(rgb)
    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
    norms = np.linalg.norm(feats, axis=1)
    return {
        "status": "loaded_and_inference_ran",
        "artifact_path": str(backbone),
        "artifact_bytes": backbone.stat().st_size,
        "artifact_sha256": _sha256_file(backbone),
        "data_companion_bytes": (
            backbone.with_suffix(".onnx.data").stat().st_size
            if backbone.with_suffix(".onnx.data").is_file()
            else None
        ),
        "sample_image": str(sample_path),
        "feature_shape": list(feats.shape),
        "feature_dtype": str(feats.dtype),
        "l2_norm_min": round(float(norms.min()), 6),
        "l2_norm_max": round(float(norms.max()), 6),
        "inference_ms_including_load": elapsed_ms,
    }


def verify_patchcore_manifests(ai_root: Path) -> dict[str, Any]:
    from ai_model.patchcore.memory_bank import PatchCoreMemoryBankRuntime
    from ai_model.registry import MultiProductModelRegistry

    registry = MultiProductModelRegistry(manifests_dir=ai_root / "manifests")
    manifests = registry.list_manifests()
    results: dict[str, Any] = {}
    for manifest in sorted(
        (m for m in manifests if m.model_type == "patchcore_anomaly"), key=lambda m: m.model_id
    ):
        entry: dict[str, Any] = {
            "model_id": manifest.model_id,
            "model_version": manifest.model_version,
            "status": manifest.status,
            "dataset_version": manifest.dataset_version,
            "product_profiles": list(manifest.product_profiles),
            "product_families": list(manifest.product_families),
            "calibrated_thresholds": dict(manifest.calibrated_thresholds),
        }
        if manifest.status != "approved":
            entry["inference"] = "skipped_not_approved"
            results[manifest.model_id] = entry
            continue
        artifact_path = registry.resolve_artifact_path(manifest)
        entry["artifact_path"] = str(artifact_path)
        entry["artifact_bytes"] = artifact_path.stat().st_size
        entry["artifact_sha256"] = _sha256_file(artifact_path)
        entry["checksum_matches_manifest"] = entry["artifact_sha256"] == manifest.artifact_checksum
        threshold = float(manifest.calibrated_thresholds.get("anomaly_threshold", 0.5))
        profile = manifest.product_profiles[0] if manifest.product_profiles else manifest.model_id
        dataset_dir = ai_root / "datasets" / "patchcore" / f"{profile}__top_down"
        runtime = PatchCoreMemoryBankRuntime(artifact_path, ai_model_root=ai_root)
        samples: dict[str, Any] = {}
        for sub in ("test/good", "test/defect"):
            image_path = _first_image(dataset_dir / sub)
            if image_path is None:
                samples[sub] = {"status": "no_image_in_split"}
                continue
            rgb = _load_rgb(image_path)
            pred = runtime.predict(rgb, anomaly_threshold=threshold)
            samples[sub] = {
                "sample_image": str(image_path),
                "image_dimensions": {"width": int(rgb.shape[1]), "height": int(rgb.shape[0])},
                "anomaly_score": pred.anomaly_score,
                "threshold": threshold,
                "is_anomalous": pred.is_anomalous,
                "bbox_xywh_norm": (
                    [round(float(v), 6) for v in pred.bbox_xywh_norm]
                    if pred.bbox_xywh_norm is not None
                    else None
                ),
                "mask_pixel_count": pred.mask_pixel_count,
                "heatmap_png_bytes": len(pred.heatmap_png_bytes),
                "heatmap_png_magic_ok": pred.heatmap_png_bytes[:8] == b"\x89PNG\r\n\x1a\n",
                "duration_ms": pred.duration_ms,
            }
        entry["samples"] = samples
        entry["inference"] = "ran_real_cpu_onnx_and_npz_coreset"
        results[manifest.model_id] = entry
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ai-model-root", type=Path, default=AI_MODEL_ROOT)
    parser.add_argument(
        "--output",
        type=Path,
        default=AI_MODEL_ROOT / "reports" / "real_inference_verification.json",
    )
    parser.add_argument(
        "--yolo-sample",
        type=Path,
        default=None,
        help="Optional real image override for YOLO/WideResNet checks.",
    )
    args = parser.parse_args()
    ai_root = args.ai_model_root.resolve()

    sample = args.yolo_sample
    if sample is None:
        preferred = ai_root / "datasets" / "patchcore" / "visa_pcb1__top_down" / "test" / "good"
        sample = _first_image(preferred) or _first_image(ai_root / "datasets" / "patchcore")
    if sample is None or not Path(sample).is_file():
        raise SystemExit("No real dataset sample image found for inference verification.")
    sample = Path(sample).resolve()
    rgb = _load_rgb(sample)

    report = {
        "generated_at_unix": int(time.time()),
        "python": sys.version.split()[0],
        "device": "cpu",
        "real_data_only": True,
        "yolo26s": verify_yolo(ai_root, sample, rgb),
        "wideresnet50_2_layer23_onnx": verify_wideresnet(ai_root, sample, rgb),
        "patchcore_approved_manifests": verify_patchcore_manifests(ai_root),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    print(f"Wrote {args.output}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
