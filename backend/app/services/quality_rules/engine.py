"""Deterministic Quality Scoring (0-100) and PASS / FAIL / MANUAL_REVIEW engine."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.models.enums import Decision, DefectSource, Severity
from app.schemas.quality_rules import QualityRulesConfig

_SEVERITY_RANK: dict[Severity, int] = {
    Severity.LOW: 1,
    Severity.MEDIUM: 2,
    Severity.HIGH: 3,
    Severity.CRITICAL: 4,
}


@dataclass(frozen=True, slots=True)
class DefectScoringInput:
    """Normalized defect record consumed by the deterministic scoring engine."""

    defect_type: str
    source: DefectSource
    severity: Severity
    confidence: float | None
    anomaly_score: float | None
    bbox: dict[str, float] | None


@dataclass(frozen=True, slots=True)
class QualityEvaluationResult:
    """Explainable score calculation and backend-owned decision snapshot."""

    quality_score: float
    decision: Decision
    quality_rule_version: str
    score_breakdown: dict[str, Any]
    kept_indices: tuple[int, ...]


def compute_bbox_iou(box_a: dict[str, float] | None, box_b: dict[str, float] | None) -> float:
    """Compute Intersection-over-Union (IoU) between normalized {x, y, width, height} boxes."""
    if not box_a or not box_b:
        return 0.0
    ax1 = float(box_a.get("x", 0.0))
    ay1 = float(box_a.get("y", 0.0))
    ax2 = ax1 + max(0.0, float(box_a.get("width", 0.0)))
    ay2 = ay1 + max(0.0, float(box_a.get("height", 0.0)))

    bx1 = float(box_b.get("x", 0.0))
    by1 = float(box_b.get("y", 0.0))
    bx2 = bx1 + max(0.0, float(box_b.get("width", 0.0)))
    by2 = by1 + max(0.0, float(box_b.get("height", 0.0)))

    inter_x1 = max(ax1, bx1)
    inter_y1 = max(ay1, by1)
    inter_x2 = min(ax2, bx2)
    inter_y2 = min(ay2, by2)
    inter_w = max(0.0, inter_x2 - inter_x1)
    inter_h = max(0.0, inter_y2 - inter_y1)
    inter_area = inter_w * inter_h
    if inter_area <= 0.0:
        return 0.0

    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union_area = area_a + area_b - inter_area
    if union_area <= 0.0:
        return 0.0
    return inter_area / union_area


def _defect_priority(item: DefectScoringInput) -> tuple[int, float]:
    score = item.confidence if item.confidence is not None else (item.anomaly_score or 0.0)
    return (_SEVERITY_RANK[item.severity], float(score))


def deduplicate_defect_indices(
    defects: list[DefectScoringInput],
    iou_threshold: float,
) -> tuple[list[int], list[dict[str, Any]]]:
    """Deduplicate overlapping detections of matching defect_type above IoU threshold."""
    if len(defects) <= 1:
        return list(range(len(defects))), []

    ordered = sorted(range(len(defects)), key=lambda i: _defect_priority(defects[i]), reverse=True)
    kept: list[int] = []
    suppressed: list[dict[str, Any]] = []

    for idx in ordered:
        candidate = defects[idx]
        norm_type = candidate.defect_type.strip().lower()
        duplicate_of: int | None = None
        max_iou = 0.0
        for k_idx in kept:
            existing = defects[k_idx]
            if existing.defect_type.strip().lower() != norm_type:
                continue
            iou = compute_bbox_iou(candidate.bbox, existing.bbox)
            if iou >= iou_threshold and iou > 0.0:
                duplicate_of = k_idx
                max_iou = iou
                break
        if duplicate_of is not None:
            suppressed.append(
                {
                    "suppressed_index": idx,
                    "kept_index": duplicate_of,
                    "defect_type": candidate.defect_type,
                    "iou": round(max_iou, 4),
                }
            )
        else:
            kept.append(idx)

    kept.sort()
    return kept, suppressed


def evaluate_quality_decision(
    *,
    defects: list[DefectScoringInput],
    inference_status: str,
    rules: QualityRulesConfig,
    rule_version: str,
) -> QualityEvaluationResult:
    """Evaluate quality score (0-100) and PASS/FAIL/MANUAL_REVIEW strictly on backend."""
    kept_indices, suppressed = deduplicate_defect_indices(
        defects, rules.deduplication_iou_threshold
    )
    active_defects = [defects[i] for i in kept_indices]

    penalties_by_severity = {
        Severity.LOW: float(rules.severity_penalties.low),
        Severity.MEDIUM: float(rules.severity_penalties.medium),
        Severity.HIGH: float(rules.severity_penalties.high),
        Severity.CRITICAL: float(rules.severity_penalties.critical),
    }

    critical_types = {t.strip().lower() for t in rules.critical_defect_types}
    type_totals: dict[str, float] = {}
    applied_items: list[dict[str, Any]] = []
    total_penalty = 0.0
    has_critical_defect = False
    has_unknown_anomaly = False
    has_low_confidence = False

    for item in active_defects:
        norm_type = item.defect_type.strip().lower()
        is_critical_item = item.severity == Severity.CRITICAL or norm_type in critical_types
        if is_critical_item:
            has_critical_defect = True
        if item.source == DefectSource.ANOMALY_MODEL or norm_type == "unknown anomaly":
            has_unknown_anomaly = True
        if (
            item.source == DefectSource.KNOWN_MODEL
            and item.confidence is not None
            and item.confidence < rules.manual_review_min_confidence
        ):
            has_low_confidence = True

        base_penalty = penalties_by_severity[item.severity]
        if item.severity == Severity.CRITICAL:
            capped_defect_penalty = base_penalty
        else:
            capped_defect_penalty = min(base_penalty, float(rules.per_defect_max_penalty))

        prev_type_total = type_totals.get(norm_type, 0.0)
        if item.severity == Severity.CRITICAL:
            applied = capped_defect_penalty
        else:
            remaining_type_budget = max(0.0, float(rules.max_total_penalty_per_type) - prev_type_total)
            applied = min(capped_defect_penalty, remaining_type_budget)

        type_totals[norm_type] = prev_type_total + applied
        total_penalty += applied
        applied_items.append(
            {
                "defect_type": item.defect_type,
                "source": item.source.value,
                "severity": item.severity.value,
                "raw_penalty": round(base_penalty, 2),
                "applied_penalty": round(applied, 2),
            }
        )

    final_score = round(max(0.0, min(100.0, 100.0 - total_penalty)), 2)

    reasons: list[str] = []
    if has_critical_defect and rules.fail_on_critical_defect:
        decision = Decision.FAIL
        reasons.append("critical_defect_detected")
    elif final_score < rules.manual_review_min_score:
        decision = Decision.FAIL
        reasons.append("score_below_manual_review_threshold")
    elif (
        (has_unknown_anomaly and rules.manual_review_on_unknown_anomaly)
        or has_low_confidence
        or inference_status in {"unavailable", "failed"}
        or final_score < rules.pass_min_score
    ):
        decision = Decision.MANUAL_REVIEW
        if has_unknown_anomaly and rules.manual_review_on_unknown_anomaly:
            reasons.append("unresolved_unknown_anomaly")
        if has_low_confidence:
            reasons.append("low_model_confidence")
        if inference_status in {"unavailable", "failed"}:
            reasons.append("model_inference_unavailable_or_failed")
        if final_score < rules.pass_min_score:
            reasons.append("score_below_pass_threshold")
    else:
        decision = Decision.PASS
        if inference_status == "partial":
            # Partial model readiness still routes to manual review unless findings already failed it.
            decision = Decision.MANUAL_REVIEW
            reasons.append("partial_model_availability_requires_review")
        else:
            reasons.append("meets_pass_thresholds")

    breakdown = {
        "rule_version": rule_version,
        "base_score": 100.0,
        "total_penalty": round(total_penalty, 2),
        "final_score": final_score,
        "decision": decision.value,
        "decision_reasons": reasons,
        "deduplicated_overlaps": suppressed,
        "applied_penalties": applied_items,
        "is_demo_default": rules.is_demo_default,
    }
    return QualityEvaluationResult(
        quality_score=final_score,
        decision=decision,
        quality_rule_version=rule_version,
        score_breakdown=breakdown,
        kept_indices=tuple(kept_indices),
    )
