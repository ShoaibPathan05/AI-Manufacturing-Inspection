"""PatchCore validation-only threshold calibration & held-out image/pixel/PRO evaluation."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
from pydantic import BaseModel
from scipy import ndimage
from sklearn.metrics import auc, roc_auc_score, roc_curve


@dataclass(frozen=True, slots=True)
class PatchCoreEvalSample:
    """Single validation or test evaluation image prediction + ground truth."""

    sample_id: str
    is_defective: bool
    image_score: float
    anomaly_map: np.ndarray | None = None
    gt_mask: np.ndarray | None = None  # binary 0/1 mask aligned with anomaly_map
    latency_ms: float | None = None


class ThresholdCalibrationResult(BaseModel):
    calibrated_threshold: float
    validation_sample_count: int
    validation_f1: float
    validation_precision: float
    validation_recall: float
    validation_fpr: float


class PatchCoreEvaluationReport(BaseModel):
    split_name: str
    sample_count: int
    threshold_used: float
    image_auroc: float | None
    image_precision: float
    image_recall: float
    image_f1: float
    false_positive_rate: float
    false_negative_rate: float
    pixel_auroc: float | None = None
    pro_score: float | None = None
    latency_mean_ms: float | None = None
    latency_p95_ms: float | None = None


def calibrate_threshold_from_validation(
    validation_samples: list[PatchCoreEvalSample],
) -> ThresholdCalibrationResult:
    """Choose anomaly threshold maximizing validation F1 strictly on validation data (test untouched)."""
    if len(validation_samples) < 2:
        raise ValueError("At least 2 validation samples are required for threshold calibration.")
    labels = [1 if s.is_defective else 0 for s in validation_samples]
    if len(set(labels)) < 2:
        raise ValueError("Validation split must contain both good and defect samples to calibrate threshold.")

    scores = np.array([s.image_score for s in validation_samples], dtype=np.float64)
    y_true = np.array(labels, dtype=np.int32)
    candidate_thresholds = np.unique(np.concatenate([scores, np.linspace(0.1, 0.95, 35)]))

    best_thr = 0.50
    best_f1 = -1.0
    best_stats = (0.0, 0.0, 0.0)
    for thr in candidate_thresholds:
        y_pred = (scores >= thr).astype(np.int32)
        tp = int(np.sum((y_pred == 1) & (y_true == 1)))
        fp = int(np.sum((y_pred == 1) & (y_true == 0)))
        fn = int(np.sum((y_pred == 0) & (y_true == 1)))
        tn = int(np.sum((y_pred == 0) & (y_true == 0)))
        prec = tp / float(tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / float(tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        fpr = fp / float(fp + tn) if (fp + tn) > 0 else 0.0
        if f1 > best_f1:
            best_f1 = f1
            best_thr = float(thr)
            best_stats = (prec, rec, fpr)

    return ThresholdCalibrationResult(
        calibrated_threshold=round(best_thr, 6),
        validation_sample_count=len(validation_samples),
        validation_f1=round(best_f1, 4),
        validation_precision=round(best_stats[0], 4),
        validation_recall=round(best_stats[1], 4),
        validation_fpr=round(best_stats[2], 4),
    )


def compute_pro_score(
    anomaly_maps: list[np.ndarray],
    gt_masks: list[np.ndarray],
    *,
    integration_limit: float = 0.30,
    num_thresholds: int = 50,
) -> float | None:
    """Compute Per-Region Overlap (PRO) AUC up to FPR<=0.30 over connected ground-truth components."""
    global_min = min(float(np.min(m)) for m in anomaly_maps)
    global_max = max(float(np.max(m)) for m in anomaly_maps)
    thresholds = np.linspace(global_min, global_max, num_thresholds)

    # Pre-sort per-image anomaly values split into background (negative) and each connected
    # defect component. Every threshold sweep then uses O(log n) binary searches instead of
    # rescanning full-resolution maps 50 times.
    per_image_values: list[tuple[np.ndarray, tuple[np.ndarray, ...]]] = []
    neg_pixels_total = 0
    has_positive_region = False
    for amap, mask in zip(anomaly_maps, gt_masks):
        binary = (mask > 0).astype(np.int32)
        comp_map, n_comp = ndimage.label(binary)
        comp_flat = comp_map.ravel()
        flat_vals = np.asarray(amap).ravel()
        if n_comp == 0:
            neg_sorted = np.sort(flat_vals)
            per_image_values.append((neg_sorted, ()))
            neg_pixels_total += int(neg_sorted.size)
            continue
        has_positive_region = True
        neg_sorted = np.sort(flat_vals[comp_flat == 0])
        comp_sorted: list[np.ndarray] = []
        for comp_id in range(1, n_comp + 1):
            vals = flat_vals[comp_flat == comp_id]
            if vals.size > 0:
                comp_sorted.append(np.sort(vals))
        per_image_values.append((neg_sorted, tuple(comp_sorted)))
        neg_pixels_total += int(neg_sorted.size)

    if not has_positive_region:
        return None

    fprs: list[float] = []
    pros: list[float] = []

    for thr in thresholds:
        region_overlaps: list[float] = []
        fp_pixels = 0
        for neg_sorted, comp_arrays in per_image_values:
            if neg_sorted.size:
                fp_pixels += int(neg_sorted.size - np.searchsorted(neg_sorted, thr, side="left"))
            for vals in comp_arrays:
                hits = int(vals.size - np.searchsorted(vals, thr, side="left"))
                region_overlaps.append(hits / float(vals.size))
        fpr = fp_pixels / float(neg_pixels_total) if neg_pixels_total > 0 else 0.0
        pro = float(np.mean(region_overlaps)) if region_overlaps else 0.0
        fprs.append(fpr)
        pros.append(pro)

    order = np.argsort(fprs)
    sorted_fprs = np.asarray(fprs, dtype=np.float64)[order]
    sorted_pros = np.asarray(pros, dtype=np.float64)[order]

    idx_keep = sorted_fprs <= integration_limit
    if not np.any(idx_keep):
        return 0.0
    clipped_fpr = np.concatenate([sorted_fprs[idx_keep], [integration_limit]])
    edge_pro = float(np.interp(integration_limit, sorted_fprs, sorted_pros))
    clipped_pro = np.concatenate([sorted_pros[idx_keep], [edge_pro]])
    area = float(auc(clipped_fpr, clipped_pro))
    return round(area / integration_limit, 4)


def evaluate_patchcore_predictions(
    samples: list[PatchCoreEvalSample],
    *,
    threshold: float,
    split_name: str = "test",
) -> PatchCoreEvaluationReport:
    """Evaluate held-out PatchCore image-level, pixel-level AUROC, PRO, FPR/FNR, and latency."""
    if not samples:
        return PatchCoreEvaluationReport(
            split_name=split_name,
            sample_count=0,
            threshold_used=threshold,
            image_auroc=None,
            image_precision=0.0,
            image_recall=0.0,
            image_f1=0.0,
            false_positive_rate=0.0,
            false_negative_rate=0.0,
        )

    y_true = np.array([1 if s.is_defective else 0 for s in samples], dtype=np.int32)
    y_score = np.array([s.image_score for s in samples], dtype=np.float64)
    y_pred = (y_score >= threshold).astype(np.int32)

    tp = int(np.sum((y_pred == 1) & (y_true == 1)))
    fp = int(np.sum((y_pred == 1) & (y_true == 0)))
    fn = int(np.sum((y_pred == 0) & (y_true == 1)))
    tn = int(np.sum((y_pred == 0) & (y_true == 0)))

    precision = tp / float(tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / float(tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    fpr = fp / float(fp + tn) if (fp + tn) > 0 else 0.0
    fnr = fn / float(fn + tp) if (fn + tp) > 0 else 0.0
    img_auroc = float(roc_auc_score(y_true, y_score)) if len(set(y_true.tolist())) == 2 else None

    pixel_maps = [s.anomaly_map for s in samples if s.anomaly_map is not None and s.gt_mask is not None]
    pixel_masks = [s.gt_mask for s in samples if s.anomaly_map is not None and s.gt_mask is not None]
    pixel_auroc: float | None = None
    pro: float | None = None
    if pixel_maps and pixel_masks:
        flat_y = np.concatenate([(m > 0).astype(np.int32).ravel() for m in pixel_masks])
        flat_s = np.concatenate([m.astype(np.float32).ravel() for m in pixel_maps])
        if len(set(flat_y.tolist())) == 2:
            pixel_auroc = round(float(roc_auc_score(flat_y, flat_s)), 4)
            pro = compute_pro_score(pixel_maps, pixel_masks)

    latencies = [s.latency_ms for s in samples if s.latency_ms is not None]
    return PatchCoreEvaluationReport(
        split_name=split_name,
        sample_count=len(samples),
        threshold_used=round(threshold, 6),
        image_auroc=round(img_auroc, 4) if img_auroc is not None else None,
        image_precision=round(precision, 4),
        image_recall=round(recall, 4),
        image_f1=round(f1, 4),
        false_positive_rate=round(fpr, 4),
        false_negative_rate=round(fnr, 4),
        pixel_auroc=pixel_auroc,
        pro_score=pro,
        latency_mean_ms=round(float(np.mean(latencies)), 2) if latencies else None,
        latency_p95_ms=round(float(np.percentile(latencies, 95)), 2) if latencies else None,
    )
