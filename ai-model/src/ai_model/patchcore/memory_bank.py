"""Product-specific PatchCore anomaly memory-bank training, ONNX/NPZ inference, and heatmap rendering."""

from __future__ import annotations

import io
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageOps
from sklearn.metrics import pairwise_distances

from ai_model.datasets.patchcore_validator import PatchCoreDatasetManifest, validate_patchcore_dataset
from ai_model.datasets.yolo_validator import IMAGE_EXTENSIONS
from ai_model.registry import (
    InputDimensions,
    ModelManifest,
    MultiProductModelRegistry,
    compute_sha256,
)
from ai_model.yolo.hardware import inspect_training_environment


@dataclass(frozen=True, slots=True)
class PatchCorePrediction:
    """Single-image PatchCore anomaly prediction keeping score separate from YOLO confidence."""

    anomaly_score: float
    anomaly_map: np.ndarray  # HxW float32 in [0.0, 1.0] (matching original image shape)
    bbox_xywh_norm: tuple[float, float, float, float] | None
    mask_pixel_count: int
    heatmap_png_bytes: bytes
    duration_ms: float
    is_anomalous: bool


def render_anomaly_heatmap_png(
    rgb_array: np.ndarray,
    anomaly_map: np.ndarray,
    *,
    alpha: float = 0.45,
) -> bytes:
    """Overlay normalized anomaly heatmap on RGB image and encode lossless PNG."""
    img_h, img_w = rgb_array.shape[:2]
    amap = cv2.resize(np.clip(anomaly_map, 0.0, 1.0).astype(np.float32), (img_w, img_h))
    heat_uint8 = np.clip(amap * 255.0, 0, 255).astype(np.uint8)
    heat_bgr = cv2.applyColorMap(heat_uint8, cv2.COLORMAP_JET)
    orig_bgr = cv2.cvtColor(rgb_array, cv2.COLOR_RGB2BGR)
    blended_bgr = cv2.addWeighted(orig_bgr, 1.0 - alpha, heat_bgr, alpha, 0.0)
    blended_rgb = cv2.cvtColor(blended_bgr, cv2.COLOR_BGR2RGB)
    buf = io.BytesIO()
    Image.fromarray(blended_rgb).save(buf, format="PNG")
    return buf.getvalue()


def _localize_anomaly_region(
    anomaly_map: np.ndarray,
    threshold: float,
) -> tuple[tuple[float, float, float, float] | None, int]:
    """Extract normalized bounding box & pixel count from thresholded anomaly map."""
    img_h, img_w = anomaly_map.shape[:2]
    mask = (anomaly_map >= threshold).astype(np.uint8)
    mask_pixels = int(mask.sum())
    if mask_pixels == 0:
        return None, 0
    ys, xs = np.where(mask > 0)
    x1 = float(xs.min()) / float(img_w)
    y1 = float(ys.min()) / float(img_h)
    x2 = float(xs.max() + 1) / float(img_w)
    y2 = float(ys.max() + 1) / float(img_h)
    bw = max(1e-4, min(1.0 - x1, x2 - x1))
    bh = max(1e-4, min(1.0 - y1, y2 - y1))
    return (round(x1, 6), round(y1, 6), round(bw, 6), round(bh, 6)), mask_pixels


def extract_multiscale_patch_features(
    rgb_array: np.ndarray,
    *,
    image_size: tuple[int, int] = (256, 256),
    patch_grid: int = 16,
) -> np.ndarray:
    """Extract deterministic local patch descriptors (RGB mean/std + Sobel gradient/Lab stats).

    Explicitly labeled 'multiscale-patch-statistics-v1' (CPU-compatible fallback descriptor
    bank when PyTorch/Anomalib WideResNet50 embeddings are unavailable locally).
    """
    target_w, target_h = image_size
    resized = cv2.resize(rgb_array, (target_w, target_h), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(resized, cv2.COLOR_RGB2LAB).astype(np.float32) / 255.0
    rgb_f = resized.astype(np.float32) / 255.0
    gray = cv2.cvtColor(resized, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
    gx = np.abs(cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3))
    gy = np.abs(cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3))
    grad = np.sqrt(gx * gx + gy * gy)

    cell_h = target_h // patch_grid
    cell_w = target_w // patch_grid
    feats: list[np.ndarray] = []
    for r in range(patch_grid):
        r0, r1 = r * cell_h, (r + 1) * cell_h
        for c in range(patch_grid):
            c0, c1 = c * cell_w, (c + 1) * cell_w
            p_rgb = rgb_f[r0:r1, c0:c1]
            p_lab = lab[r0:r1, c0:c1]
            p_grad = grad[r0:r1, c0:c1]
            vec = np.concatenate(
                [
                    p_rgb.mean(axis=(0, 1)),
                    p_rgb.std(axis=(0, 1)),
                    p_lab.mean(axis=(0, 1)),
                    p_lab.std(axis=(0, 1)),
                    np.array(
                        [
                            float(p_grad.mean()),
                            float(p_grad.max()),
                            float(p_grad.std()),
                        ],
                        dtype=np.float32,
                    ),
                ]
            )
            feats.append(vec)
    return np.vstack(feats).astype(np.float32)  # [patch_grid*patch_grid, D]


def greedy_coreset_subsample(
    embeddings: np.ndarray,
    *,
    ratio: float = 0.25,
    max_samples: int = 2048,
    min_samples: int = 256,
    seed: int = 42,
) -> np.ndarray:
    """Deterministic k-center greedy coreset selection matching PatchCore subsampling strategy."""
    n = embeddings.shape[0]
    target = min(n, max_samples, max(min_samples, int(round(n * ratio))))
    if n <= target:
        return embeddings.copy()

    rng = np.random.default_rng(seed)
    first_idx = int(rng.integers(0, n))
    selected_indices = [first_idx]
    min_dists = pairwise_distances(embeddings, embeddings[first_idx : first_idx + 1]).ravel()

    for _ in range(1, target):
        next_idx = int(np.argmax(min_dists))
        selected_indices.append(next_idx)
        dists = pairwise_distances(embeddings, embeddings[next_idx : next_idx + 1]).ravel()
        min_dists = np.minimum(min_dists, dists)

    return embeddings[selected_indices].copy()


class PatchCoreMemoryBankRuntime:
    """Loads & runs a product-specific `.npz` PatchCore coreset memory bank."""

    def __init__(self, artifact_path: Path, *, ai_model_root: Path | None = None) -> None:
        self._path = Path(artifact_path).resolve()
        data = np.load(self._path, allow_pickle=False)
        self._memory_bank = np.asarray(data["memory_bank"], dtype=np.float32)
        self._mean = np.asarray(data["feature_mean"], dtype=np.float32)
        self._std = np.asarray(data["feature_std"], dtype=np.float32)
        self._score_scale = float(data["score_scale"])
        self._image_size = (int(data["image_width"]), int(data["image_height"]))
        self._patch_grid = int(data["patch_grid"])
        self._feature_backend = (
            str(data["feature_backend"].item())
            if "feature_backend" in data
            else "multiscale-patch-statistics-v1"
        )
        self._apply_zscore = (
            bool(int(data["apply_zscore"].item())) if "apply_zscore" in data else True
        )
        self._wrn_extractor = None
        if self._feature_backend == "wideresnet50_2_onnx":
            from ai_model.patchcore.backbone_onnx import WideResNetOnnxFeatureExtractor

            rel_backbone = str(data["backbone_onnx_path"].item())
            backbone_sha = (
                str(data["backbone_onnx_sha256"].item())
                if "backbone_onnx_sha256" in data
                else None
            )
            candidates = [Path(rel_backbone)]
            if ai_model_root is not None:
                candidates.insert(0, Path(ai_model_root).resolve() / rel_backbone)
            for parent in self._path.parents:
                candidates.append(parent / rel_backbone)
            resolved_backbone = next((c.resolve() for c in candidates if c.is_file()), None)
            if resolved_backbone is None:
                raise FileNotFoundError(
                    f"PatchCore bank references WideResNet50-2 ONNX backbone '{rel_backbone}', "
                    "but the file was not found under ai_model_root."
                )
            self._wrn_extractor = get_cached_wrn_extractor(
                str(resolved_backbone),
                input_size=self._image_size,
                expected_sha256=backbone_sha,
            )

    def predict(
        self,
        rgb_array: np.ndarray,
        *,
        anomaly_threshold: float = 0.50,
        render_heatmap: bool = True,
    ) -> PatchCorePrediction:
        started = time.perf_counter()
        orig_h, orig_w = rgb_array.shape[:2]
        if self._wrn_extractor is not None:
            feats = self._wrn_extractor.extract(rgb_array)
        else:
            feats = extract_multiscale_patch_features(
                rgb_array,
                image_size=self._image_size,
                patch_grid=self._patch_grid,
            )
        norm_feats = (
            (feats - self._mean) / np.maximum(self._std, 1e-6) if self._apply_zscore else feats
        )
        dists = pairwise_distances(norm_feats, self._memory_bank).min(axis=1)
        # Sigmoid calibration anchored around observed normal training scale -> bounded [0, 1].
        norm_dists = 1.0 / (
            1.0 + np.exp(-((dists - self._score_scale) / max(0.08, self._score_scale * 0.35)))
        )
        grid_map = norm_dists.reshape(self._patch_grid, self._patch_grid).astype(np.float32)
        full_map = cv2.resize(grid_map, (orig_w, orig_h), interpolation=cv2.INTER_CUBIC)
        full_map = np.clip(full_map, 0.0, 1.0).astype(np.float32)

        image_score = round(float(np.max(full_map)), 6)
        bbox, mask_px = _localize_anomaly_region(full_map, anomaly_threshold)
        heatmap_png = render_anomaly_heatmap_png(rgb_array, full_map) if render_heatmap else b""
        elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)

        return PatchCorePrediction(
            anomaly_score=image_score,
            anomaly_map=full_map,
            bbox_xywh_norm=bbox,
            mask_pixel_count=mask_px,
            heatmap_png_bytes=heatmap_png,
            duration_ms=elapsed_ms,
            is_anomalous=image_score >= anomaly_threshold,
        )


@lru_cache(maxsize=2)
def get_cached_wrn_extractor(
    onnx_path: str,
    *,
    input_size: tuple[int, int] = (224, 224),
    expected_sha256: str | None = None,
):
    """Cache WideResNet50-2 ONNX session to avoid reloading ~95MB weights per observation."""
    from ai_model.patchcore.backbone_onnx import WideResNetOnnxFeatureExtractor

    return WideResNetOnnxFeatureExtractor(
        Path(onnx_path),
        input_size=input_size,
        expected_sha256=expected_sha256,
    )


@lru_cache(maxsize=8)
def get_cached_patchcore_runtime(
    artifact_path: str,
    *,
    ai_model_root: str | None = None,
) -> PatchCoreMemoryBankRuntime:
    """Cache loaded PatchCore memory-bank runtime by resolved artifact path."""
    return PatchCoreMemoryBankRuntime(
        Path(artifact_path),
        ai_model_root=Path(ai_model_root) if ai_model_root else None,
    )


class AnomalibOnnxRuntime:
    """Runs exported Anomalib PatchCore `.onnx` graphs via ONNX Runtime 1.22."""

    def __init__(
        self,
        onnx_path: Path,
        *,
        input_size: tuple[int, int] = (256, 256),
        score_min: float = 0.0,
        score_max: float = 1.0,
    ) -> None:
        import onnxruntime as ort

        self._onnx_path = Path(onnx_path).resolve()
        self._input_size = input_size
        self._score_min = score_min
        self._score_max = max(score_min + 1e-6, score_max)
        self._session = ort.InferenceSession(str(self._onnx_path), providers=["CPUExecutionProvider"])
        self._input_name = self._session.get_inputs()[0].name

    def predict(
        self,
        rgb_array: np.ndarray,
        *,
        anomaly_threshold: float = 0.50,
    ) -> PatchCorePrediction:
        started = time.perf_counter()
        orig_h, orig_w = rgb_array.shape[:2]
        resized = cv2.resize(rgb_array, self._input_size, interpolation=cv2.INTER_LINEAR)
        img_f = resized.astype(np.float32) / 255.0
        mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
        tensor = np.transpose((img_f - mean) / std, (2, 0, 1))[None, ...]

        outputs = self._session.run(None, {self._input_name: tensor})
        # Anomalib ONNX exports typically output [anomaly_map] or [pred_score, anomaly_map].
        raw_map = np.asarray(outputs[-1], dtype=np.float32).squeeze()
        if raw_map.ndim != 2:
            raw_map = np.full(self._input_size[::-1], float(np.mean(raw_map)), dtype=np.float32)
        norm_map = np.clip((raw_map - self._score_min) / (self._score_max - self._score_min), 0.0, 1.0)
        full_map = cv2.resize(norm_map, (orig_w, orig_h), interpolation=cv2.INTER_LINEAR)
        raw_score = float(np.asarray(outputs[0]).squeeze()) if len(outputs) >= 2 else float(full_map.max())
        norm_score = max(0.0, min(1.0, (raw_score - self._score_min) / (self._score_max - self._score_min)))

        bbox, mask_px = _localize_anomaly_region(full_map, anomaly_threshold)
        heatmap_png = render_anomaly_heatmap_png(rgb_array, full_map)
        elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
        return PatchCorePrediction(
            anomaly_score=round(norm_score, 6),
            anomaly_map=full_map,
            bbox_xywh_norm=bbox,
            mask_pixel_count=mask_px,
            heatmap_png_bytes=heatmap_png,
            duration_ms=elapsed_ms,
            is_anomalous=norm_score >= anomaly_threshold,
        )


def build_coreset_memory_bank_from_good_images(
    *,
    dataset_dir: Path,
    output_dir: Path,
    model_id: str,
    model_version: str,
    image_size: tuple[int, int] = (256, 256),
    patch_grid: int = 16,
    coreset_ratio: float = 0.25,
    max_coreset_samples: int = 2048,
    max_train_images: int | None = None,
    backbone_onnx_path: Path | None = None,
    manifests_dir: Path | None = None,
) -> ModelManifest:
    """Train a product- & view-specific PatchCore coreset memory bank strictly from validated good samples."""
    report = validate_patchcore_dataset(dataset_dir)
    if not report.valid:
        raise ValueError(
            "PatchCore dataset validation failed: " + "; ".join(report.errors[:5])
        )

    good_dir = (dataset_dir / "train" / "good").resolve()
    good_files = sorted(
        p for p in good_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
    )
    if not good_files:
        raise ValueError(f"No valid training images found in {good_dir}")
    total_good_available = len(good_files)
    if max_train_images is not None and 0 < max_train_images < len(good_files):
        # Deterministic evenly spaced subset bounds CPU time & RAM on large approved datasets.
        pick = np.linspace(0, len(good_files) - 1, num=max_train_images).round().astype(int)
        good_files = [good_files[int(i)] for i in sorted(set(pick.tolist()))]

    ds_manifest = PatchCoreDatasetManifest.model_validate_json(
        (dataset_dir / "dataset_manifest.json").read_text(encoding="utf-8")
    )

    wrn_extractor = None
    feature_backend = "multiscale-patch-statistics-v1"
    apply_zscore = True
    rel_backbone = ""
    backbone_sha = ""
    effective_image_size = image_size
    effective_patch_grid = patch_grid

    if backbone_onnx_path is not None:
        from ai_model.patchcore.backbone_onnx import WideResNetOnnxFeatureExtractor

        effective_image_size = (224, 224) if image_size == (256, 256) else image_size
        resolved_bb = Path(backbone_onnx_path).resolve()
        backbone_sha = compute_sha256(resolved_bb)
        wrn_extractor = WideResNetOnnxFeatureExtractor(
            resolved_bb,
            input_size=effective_image_size,
            expected_sha256=backbone_sha,
        )
        feature_backend = "wideresnet50_2_onnx"
        apply_zscore = False

    patch_batches: list[np.ndarray] = []
    for path in good_files:
        with Image.open(path) as img:
            rgb = np.asarray(ImageOps.exif_transpose(img).convert("RGB"), dtype=np.uint8)
        if wrn_extractor is not None:
            feats = wrn_extractor.extract(rgb)
            effective_patch_grid = int(round(np.sqrt(feats.shape[0])))
        else:
            feats = extract_multiscale_patch_features(
                rgb, image_size=effective_image_size, patch_grid=effective_patch_grid
            )
        patch_batches.append(feats)

    all_patches = np.vstack(patch_batches)
    mean = all_patches.mean(axis=0).astype(np.float32)
    # Clamp feature std to avoid near-constant channel amplification under tiny lighting jitter.
    std = np.maximum(all_patches.std(axis=0), 0.05).astype(np.float32)
    norm_batches = (
        [(batch - mean) / std for batch in patch_batches] if apply_zscore else patch_batches
    )
    norm_patches = np.vstack(norm_batches)
    coreset = greedy_coreset_subsample(
        norm_patches, ratio=coreset_ratio, max_samples=max_coreset_samples
    )

    # Calibrate normal distance scale via leave-one-image-out across normal training images.
    loo_maxima: list[float] = []
    if len(norm_batches) >= 2:
        sample_cap = min(len(norm_batches), 40)
        for idx in range(sample_cap):
            query_batch = norm_batches[idx]
            ref_pool = coreset if len(norm_batches) > 25 else np.vstack([b for j, b in enumerate(norm_batches) if j != idx])
            d_min = pairwise_distances(query_batch, ref_pool).min(axis=1)
            loo_maxima.append(float(np.percentile(d_min, 99)))
    if apply_zscore:
        base_scale = max(loo_maxima) if loo_maxima else 1.5
        score_scale = max(2.0, float(base_scale) * 1.25)
    else:
        base_scale = float(np.median(loo_maxima)) if loo_maxima else 0.35
        score_scale = max(0.15, float(base_scale) * 1.35)

    out_dir = output_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = out_dir / "memory_bank.npz"

    registry = MultiProductModelRegistry(manifests_dir=manifests_dir)
    ai_root = registry.manifests_dir.parent
    if backbone_onnx_path is not None:
        try:
            rel_backbone = Path(backbone_onnx_path).resolve().relative_to(ai_root).as_posix()
        except ValueError:
            rel_backbone = str(Path(backbone_onnx_path).resolve())

    save_kwargs: dict[str, Any] = {
        "memory_bank": coreset,
        "feature_mean": mean,
        "feature_std": std,
        "score_scale": np.array(score_scale, dtype=np.float32),
        "image_width": np.array(effective_image_size[0], dtype=np.int32),
        "image_height": np.array(effective_image_size[1], dtype=np.int32),
        "patch_grid": np.array(effective_patch_grid, dtype=np.int32),
        "feature_backend": np.array(feature_backend),
        "apply_zscore": np.array(1 if apply_zscore else 0, dtype=np.int32),
    }
    if backbone_onnx_path is not None:
        save_kwargs["backbone_onnx_path"] = np.array(rel_backbone)
        save_kwargs["backbone_onnx_sha256"] = np.array(backbone_sha)
    np.savez_compressed(artifact_path, **save_kwargs)

    try:
        rel_artifact = artifact_path.relative_to(ai_root).as_posix()
    except ValueError:
        rel_artifact = str(artifact_path)

    manifest = ModelManifest(
        model_id=model_id,
        model_version=model_version,
        model_type="patchcore_anomaly",
        artifact_format="patchcore_npz",
        product_families=[ds_manifest.product_family],
        product_profiles=[
            p for p in (ds_manifest.product_profile, ds_manifest.product_id) if p
        ],
        camera_views=[ds_manifest.camera_view],
        framework_version=(
            "patchcore-wideresnet50_2-onnx-v1"
            if backbone_onnx_path is not None
            else "multiscale-patch-statistics-coreset-v1"
        ),
        input_dimensions=InputDimensions(
            width=effective_image_size[0], height=effective_image_size[1]
        ),
        preprocessing_version="exif-rgb-imagenet-v1" if backbone_onnx_path else "exif-rgb-v1",
        defect_class_mapping={"0": "Unknown anomaly"},
        dataset_version=ds_manifest.dataset_version,
        training_date=datetime.now(timezone.utc),
        validation_metrics={},
        calibrated_thresholds={"anomaly_threshold": 0.50},
        artifact_checksum=compute_sha256(artifact_path),
        artifact_path=rel_artifact,
        status="draft",
        notes=(
            f"PatchCore bank ({feature_backend}, {len(good_files)} of {total_good_available} good train imgs "
            f"-> {len(coreset)} coreset patches); pending validation calibration."
        ),
    )
    registry.register_manifest(manifest, overwrite=True)
    return manifest


def calibrate_and_evaluate_patchcore_bank(
    *,
    dataset_dir: Path,
    model_id: str,
    model_version: str,
    manifests_dir: Path | None = None,
    ai_model_root: Path | None = None,
) -> tuple[ModelManifest, dict[str, Any]]:
    """Calibrate anomaly_threshold on validation split ONLY, then evaluate untouched test split & approve."""
    from ai_model.patchcore.evaluator import (
        PatchCoreEvalSample,
        calibrate_threshold_from_validation,
        evaluate_patchcore_predictions,
    )

    registry = MultiProductModelRegistry(manifests_dir=manifests_dir)
    ai_root = (ai_model_root or registry.manifests_dir.parent).resolve()
    target_manifest = next(
        (
            m
            for m in registry.list_manifests()
            if m.model_id == model_id and m.model_version == model_version
        ),
        None,
    )
    if target_manifest is None:
        raise FileNotFoundError(f"Manifest {model_id}:{model_version} not registered.")
    artifact = registry.resolve_artifact_path(target_manifest)
    runtime = PatchCoreMemoryBankRuntime(artifact, ai_model_root=ai_root)

    ds = Path(dataset_dir).resolve()

    def _collect_split(
        split_name: str, *, threshold: float, collect_maps: bool
    ) -> list[PatchCoreEvalSample]:
        out: list[PatchCoreEvalSample] = []
        for label_val, sub in ((0, "good"), (1, "defect")):
            split_dir = ds / split_name / sub
            if not split_dir.is_dir():
                continue
            for img_path in sorted(
                p for p in split_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
            ):
                with Image.open(img_path) as im:
                    rgb = np.asarray(ImageOps.exif_transpose(im).convert("RGB"), dtype=np.uint8)
                pred = runtime.predict(
                    rgb, anomaly_threshold=threshold, render_heatmap=collect_maps
                )
                gt_mask = None
                eval_map = None
                if collect_maps:
                    eval_w = min(rgb.shape[1], 256)
                    eval_h = min(rgb.shape[0], 256)
                    eval_map = (
                        cv2.resize(pred.anomaly_map, (eval_w, eval_h), interpolation=cv2.INTER_LINEAR)
                        if pred.anomaly_map.shape[:2] != (eval_h, eval_w)
                        else pred.anomaly_map
                    )
                    if label_val == 0:
                        gt_mask = np.zeros((eval_h, eval_w), dtype=np.uint8)
                    else:
                        m_cand = ds / "ground_truth" / split_name / "defect" / f"{img_path.stem}.png"
                        if m_cand.is_file():
                            gt_raw = cv2.imread(str(m_cand), cv2.IMREAD_GRAYSCALE)
                            if gt_raw is not None:
                                if gt_raw.shape[:2] != (eval_h, eval_w):
                                    gt_raw = cv2.resize(
                                        gt_raw,
                                        (eval_w, eval_h),
                                        interpolation=cv2.INTER_NEAREST,
                                    )
                                gt_mask = (gt_raw > 0).astype(np.uint8)
                out.append(
                    PatchCoreEvalSample(
                        sample_id=f"{split_name}/{sub}/{img_path.name}",
                        is_defective=bool(label_val),
                        image_score=pred.anomaly_score,
                        anomaly_map=eval_map,
                        gt_mask=gt_mask,
                        latency_ms=pred.duration_ms,
                    )
                )
        return out

    val_samples = _collect_split("validation", threshold=0.50, collect_maps=False)
    calib = calibrate_threshold_from_validation(val_samples)

    test_samples = _collect_split(
        "test", threshold=calib.calibrated_threshold, collect_maps=True
    )
    eval_rep = evaluate_patchcore_predictions(
        test_samples, threshold=calib.calibrated_threshold, split_name="test"
    )

    metrics = {
        "calibrated_on": "validation",
        "calibrated_threshold": calib.calibrated_threshold,
        "validation_f1": calib.validation_f1,
        "validation_precision": calib.validation_precision,
        "validation_recall": calib.validation_recall,
        "validation_fpr": calib.validation_fpr,
        "test_total_images": eval_rep.sample_count,
        "image_auroc": eval_rep.image_auroc,
        "pixel_auroc": eval_rep.pixel_auroc,
        "pro_score": eval_rep.pro_score,
        "image_precision": eval_rep.image_precision,
        "image_recall": eval_rep.image_recall,
        "image_f1": eval_rep.image_f1,
        "false_positive_rate": eval_rep.false_positive_rate,
        "false_negative_rate": eval_rep.false_negative_rate,
        "mean_latency_ms": eval_rep.latency_mean_ms,
        "p95_latency_ms": eval_rep.latency_p95_ms,
    }
    validated = target_manifest.model_copy(
        update={
            "validation_metrics": metrics,
            "calibrated_thresholds": {"anomaly_threshold": calib.calibrated_threshold},
            "status": "validated",
        }
    )
    registry.register_manifest(validated, overwrite=True)
    approved = registry.approve_manifest(model_id, model_version)
    return approved, metrics


def train_anomalib_patchcore(
    *,
    dataset_dir: Path,
    output_dir: Path,
    model_id: str,
    model_version: str,
    backbone: str = "wide_resnet50_2",
    coreset_sampling_ratio: float = 0.1,
    image_size: tuple[int, int] = (256, 256),
    manifests_dir: Path | None = None,
) -> ModelManifest:
    """Train & export an Anomalib PatchCore model when PyTorch + Anomalib are available."""
    report = validate_patchcore_dataset(dataset_dir)
    if not report.valid:
        raise ValueError(
            "PatchCore dataset validation failed: " + "; ".join(report.errors[:5])
        )

    hw = inspect_training_environment(output_dir.parent)
    if not hw.installed_packages.get("anomalib") or not hw.installed_packages.get("torch"):
        raise RuntimeError(
            "Anomalib/PyTorch are not installed in this environment. "
            "Use ai-model/scripts/cloud_gpu_train.py patchcore on Google Colab / ai-model/.venv "
            "or run build_coreset_memory_bank_from_good_images() when NPZ coreset artifacts are intended."
        )

    from anomalib.data import Folder  # type: ignore[import-not-found]
    from anomalib.engine import Engine  # type: ignore[import-not-found]
    from anomalib.models import Patchcore  # type: ignore[import-not-found]

    ds_manifest = PatchCoreDatasetManifest.model_validate_json(
        (dataset_dir / "dataset_manifest.json").read_text(encoding="utf-8")
    )

    datamodule = Folder(
        name=ds_manifest.product_profile,
        root=str(dataset_dir.resolve()),
        normal_dir="train/good",
        abnormal_dir="validation/defect",
        normal_test_dir="validation/good",
        image_size=image_size,
    )
    model = Patchcore(backbone=backbone, coreset_sampling_ratio=coreset_sampling_ratio)
    out_dir = output_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    engine = Engine(default_root_dir=str(out_dir))
    engine.fit(datamodule=datamodule, model=model)
    exported = engine.export(model=model, export_type="onnx", export_root=str(out_dir))
    exported_path = Path(str(exported))

    registry = MultiProductModelRegistry(manifests_dir=manifests_dir)
    ai_root = registry.manifests_dir.parent
    try:
        rel_artifact = exported_path.relative_to(ai_root).as_posix()
    except ValueError:
        rel_artifact = str(exported_path)

    manifest = ModelManifest(
        model_id=model_id,
        model_version=model_version,
        model_type="patchcore_anomaly",
        artifact_format="anomalib_onnx",
        product_families=[ds_manifest.product_family],
        product_profiles=[
            p for p in (ds_manifest.product_profile, ds_manifest.product_id) if p
        ],
        camera_views=[ds_manifest.camera_view],
        framework_version=f"anomalib-{hw.installed_packages['anomalib']}:{backbone}",
        input_dimensions=InputDimensions(width=image_size[0], height=image_size[1]),
        preprocessing_version="exif-rgb-imagenet-v1",
        defect_class_mapping={"0": "Unknown anomaly"},
        dataset_version=ds_manifest.dataset_version,
        training_date=datetime.now(timezone.utc),
        validation_metrics={},
        calibrated_thresholds={"anomaly_threshold": 0.50},
        artifact_checksum=compute_sha256(exported_path),
        artifact_path=rel_artifact,
        status="draft",
    )
    registry.register_manifest(manifest)
    return manifest
