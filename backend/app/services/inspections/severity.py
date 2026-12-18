"""Deterministic rule-driven defect severity assignment."""

from __future__ import annotations

from app.models.enums import DefectSource, Severity


def classify_defect_severity(
    *,
    defect_type: str,
    source: DefectSource,
    area_ratio: float | None,
    confidence: float | None,
    anomaly_score: float | None,
    critical_defect_types: list[str],
    severity_hint: Severity | None = None,
) -> Severity:
    """Determine defect severity canonically on the backend."""
    normalized_type = defect_type.strip().lower()
    critical_set = {item.strip().lower() for item in critical_defect_types}

    if normalized_type in critical_set or severity_hint == Severity.CRITICAL:
        return Severity.CRITICAL

    if severity_hint is not None:
        return severity_hint

    ratio = float(area_ratio) if area_ratio is not None else 0.0
    if ratio >= 0.05:
        return Severity.HIGH

    if source == DefectSource.ANOMALY_MODEL:
        score = float(anomaly_score) if anomaly_score is not None else 0.0
        if score >= 0.85:
            return Severity.HIGH
        if score >= 0.60 or ratio >= 0.005:
            return Severity.MEDIUM
        return Severity.LOW

    if ratio >= 0.005 and (confidence is None or confidence >= 0.50):
        return Severity.MEDIUM

    if normalized_type in {"scratch", "dent"} and (confidence is None or confidence >= 0.50):
        return Severity.MEDIUM

    return Severity.LOW
