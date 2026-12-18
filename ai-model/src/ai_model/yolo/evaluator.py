"""YOLO known-defect evaluation metrics (Precision, Recall, F1, mAP@50, mAP@50-95, FP/FN, latency)."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from pydantic import BaseModel, Field

from ai_model.yolo.onnx_runner import YoloBoxDetection


@dataclass(frozen=True, slots=True)
class GroundTruthBox:
    """Ground-truth annotation box in normalized [0, 1] coordinates."""

    class_id: int
    defect_type: str
    x: float
    y: float
    width: float
    height: float


@dataclass(frozen=True, slots=True)
class ImageEvalSample:
    """Single held-out test/val sample comparing ground truth against predicted boxes."""

    image_id: str
    product_family: str
    ground_truth: list[GroundTruthBox]
    predictions: list[YoloBoxDetection]
    latency_ms: float | None = None


class ClassDetectionMetrics(BaseModel):
    class_name: str
    gt_count: int
    pred_count: int
    true_positives: int
    false_positives: int
    false_negatives: int
    precision: float
    recall: float
    f1_score: float
    ap50: float


class YoloEvaluationReport(BaseModel):
    sample_count: int
    precision: float
    recall: float
    f1_score: float
    map_50: float
    map_50_95: float
    total_true_positives: int
    total_false_positives: int
    total_false_negatives: int
    per_class: dict[str, ClassDetectionMetrics] = Field(default_factory=dict)
    per_product_family: dict[str, dict[str, Any]] = Field(default_factory=dict)
    latency_mean_ms: float | None = None
    latency_p95_ms: float | None = None


def _box_iou_xywh(
    a: tuple[float, float, float, float],
    b: tuple[float, float, float, float],
) -> float:
    ax1, ay1, aw, ah = a
    bx1, by1, bw, bh = b
    ax2, ay2 = ax1 + aw, ay1 + ah
    bx2, by2 = bx1 + bw, by1 + bh
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0.0:
        return 0.0
    union = max(0.0, aw * ah) + max(0.0, bw * bh) - inter
    return inter / union if union > 0.0 else 0.0


def _compute_ap_for_class(
    *,
    samples: list[ImageEvalSample],
    target_class: str,
    iou_threshold: float,
) -> tuple[float, int, int, int, int, int]:
    """Return (ap, tp, fp, fn, gt_count, pred_count) using 101-point COCO AP interpolation."""
    gt_by_image: dict[str, list[GroundTruthBox]] = {}
    matched_by_image: dict[str, list[bool]] = {}
    preds_flat: list[tuple[float, str, YoloBoxDetection]] = []
    gt_total = 0

    for sample in samples:
        cls_gts = [g for g in sample.ground_truth if g.defect_type == target_class]
        gt_by_image[sample.image_id] = cls_gts
        matched_by_image[sample.image_id] = [False] * len(cls_gts)
        gt_total += len(cls_gts)

        for pred in sample.predictions:
            if pred.defect_type == target_class:
                preds_flat.append((pred.confidence, sample.image_id, pred))

    pred_total = len(preds_flat)
    if gt_total == 0 and pred_total == 0:
        return 0.0, 0, 0, 0, 0, 0
    if gt_total == 0:
        return 0.0, 0, pred_total, 0, 0, pred_total
    if pred_total == 0:
        return 0.0, 0, 0, gt_total, gt_total, 0

    preds_flat.sort(key=lambda item: item[0], reverse=True)
    tp_arr = np.zeros(pred_total, dtype=np.float64)
    fp_arr = np.zeros(pred_total, dtype=np.float64)

    for idx, (_, img_id, pred) in enumerate(preds_flat):
        gts = gt_by_image[img_id]
        matched = matched_by_image[img_id]
        best_iou = 0.0
        best_gt_idx = -1
        for g_idx, gt in enumerate(gts):
            if matched[g_idx]:
                continue
            iou = _box_iou_xywh((pred.x, pred.y, pred.width, pred.height), (gt.x, gt.y, gt.width, gt.height))
            if iou > best_iou:
                best_iou = iou
                best_gt_idx = g_idx
        if best_iou >= iou_threshold and best_gt_idx >= 0:
            matched[best_gt_idx] = True
            tp_arr[idx] = 1.0
        else:
            fp_arr[idx] = 1.0

    tp_cum = np.cumsum(tp_arr)
    fp_cum = np.cumsum(fp_arr)
    recalls = tp_cum / float(gt_total)
    precisions = tp_cum / np.maximum(tp_cum + fp_cum, 1e-12)

    mrec = np.concatenate(([0.0], recalls, [1.0]))
    mpre = np.concatenate(([1.0], precisions, [0.0]))
    for i in range(len(mpre) - 2, -1, -1):
        mpre[i] = max(mpre[i], mpre[i + 1])

    recall_grid = np.linspace(0.0, 1.0, 101)
    # Use the highest precision achieved at recall >= threshold (standard 101-point COCO PR curve).
    interp_prec = np.array(
        [
            float(np.max(precisions[recalls >= r])) if np.any(recalls >= r) else 0.0
            for r in recall_grid
        ],
        dtype=np.float64,
    )
    ap = float(np.mean(interp_prec))

    tp_sum = int(tp_arr.sum())
    fp_sum = int(fp_arr.sum())
    fn_sum = gt_total - tp_sum
    return ap, tp_sum, fp_sum, fn_sum, gt_total, pred_total


def evaluate_yolo_predictions(samples: list[ImageEvalSample]) -> YoloEvaluationReport:
    """Compute held-out detection precision, recall, F1, mAP@50, mAP@50-95, FP/FN, latency."""
    if not samples:
        return YoloEvaluationReport(
            sample_count=0,
            precision=0.0,
            recall=0.0,
            f1_score=0.0,
            map_50=0.0,
            map_50_95=0.0,
            total_true_positives=0,
            total_false_positives=0,
            total_false_negatives=0,
        )

    classes = sorted(
        {
            *(g.defect_type for s in samples for g in s.ground_truth),
            *(p.defect_type for s in samples for p in s.predictions),
        }
    )

    iou_thresholds = [round(0.50 + 0.05 * k, 2) for k in range(10)]
    per_class_metrics: dict[str, ClassDetectionMetrics] = {}
    ap50_list: list[float] = []
    ap50_95_list: list[float] = []
    tot_tp = 0
    tot_fp = 0
    tot_fn = 0

    for cls_name in classes:
        ap50, tp50, fp50, fn50, gt_cnt, pred_cnt = _compute_ap_for_class(
            samples=samples, target_class=cls_name, iou_threshold=0.50
        )
        prec = tp50 / float(tp50 + fp50) if (tp50 + fp50) > 0 else 0.0
        rec = tp50 / float(tp50 + fn50) if (tp50 + fn50) > 0 else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0

        aps = [ap50]
        for thr in iou_thresholds[1:]:
            ap_t, *_ = _compute_ap_for_class(
                samples=samples, target_class=cls_name, iou_threshold=thr
            )
            aps.append(ap_t)

        if gt_cnt > 0:
            ap50_list.append(ap50)
            ap50_95_list.append(float(np.mean(aps)))

        tot_tp += tp50
        tot_fp += fp50
        tot_fn += fn50
        per_class_metrics[cls_name] = ClassDetectionMetrics(
            class_name=cls_name,
            gt_count=gt_cnt,
            pred_count=pred_cnt,
            true_positives=tp50,
            false_positives=fp50,
            false_negatives=fn50,
            precision=round(prec, 4),
            recall=round(rec, 4),
            f1_score=round(f1, 4),
            ap50=round(ap50, 4),
        )

    overall_prec = tot_tp / float(tot_tp + tot_fp) if (tot_tp + tot_fp) > 0 else 0.0
    overall_rec = tot_tp / float(tot_tp + tot_fn) if (tot_tp + tot_fn) > 0 else 0.0
    overall_f1 = (
        2 * overall_prec * overall_rec / (overall_prec + overall_rec)
        if (overall_prec + overall_rec) > 0
        else 0.0
    )

    # Per product-family breakdown
    by_family: dict[str, list[ImageEvalSample]] = defaultdict(list)
    for s in samples:
        by_family[s.product_family].append(s)
    family_summary: dict[str, dict[str, Any]] = {}
    if len(by_family) > 1 or "__eval__" not in by_family:
        for fam, fam_samples in sorted(by_family.items()):
            fam_classes = sorted(
                {
                    *(g.defect_type for s in fam_samples for g in s.ground_truth),
                    *(p.defect_type for s in fam_samples for p in s.predictions),
                }
            )
            f_tp = f_fp = f_fn = 0
            f_ap50: list[float] = []
            for cname in fam_classes:
                ap, tp, fp, fn, gt_c, _ = _compute_ap_for_class(
                    samples=fam_samples, target_class=cname, iou_threshold=0.50
                )
                f_tp += tp
                f_fp += fp
                f_fn += fn
                if gt_c > 0:
                    f_ap50.append(ap)
            fp_prec = f_tp / float(f_tp + f_fp) if (f_tp + f_fp) > 0 else 0.0
            fp_rec = f_tp / float(f_tp + f_fn) if (f_tp + f_fn) > 0 else 0.0
            family_summary[fam] = {
                "sample_count": len(fam_samples),
                "true_positives": f_tp,
                "false_positives": f_fp,
                "false_negatives": f_fn,
                "precision": round(fp_prec, 4),
                "recall": round(fp_rec, 4),
                "map_50": round(float(np.mean(f_ap50)), 4) if f_ap50 else 0.0,
            }

    latencies = [s.latency_ms for s in samples if s.latency_ms is not None]
    lat_mean = round(float(np.mean(latencies)), 2) if latencies else None
    lat_p95 = round(float(np.percentile(latencies, 95)), 2) if latencies else None

    return YoloEvaluationReport(
        sample_count=len(samples),
        precision=round(overall_prec, 4),
        recall=round(overall_rec, 4),
        f1_score=round(overall_f1, 4),
        map_50=round(float(np.mean(ap50_list)), 4) if ap50_list else 0.0,
        map_50_95=round(float(np.mean(ap50_95_list)), 4) if ap50_95_list else 0.0,
        total_true_positives=tot_tp,
        total_false_positives=tot_fp,
        total_false_negatives=tot_fn,
        per_class=per_class_metrics,
        per_product_family=family_summary,
        latency_mean_ms=lat_mean,
        latency_p95_ms=lat_p95,
    )
