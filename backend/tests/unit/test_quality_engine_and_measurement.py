"""Unit tests for deterministic scoring engine, severity classification, measurement, and EXIF preprocessing."""

from __future__ import annotations

import io

import pytest
from PIL import Image

from app.core.exceptions import AppError
from app.integrations.ai_model.contracts import NormalizedBBox
from app.integrations.ai_model.measurement import measure_defect_area
from app.integrations.ai_model.preprocessing import preprocess_image_bytes
from app.models.enums import Decision, DefectSource, Severity
from app.schemas.quality_rules import QualityRulesConfig, SeverityPenaltiesConfig
from app.services.inspections.severity import classify_defect_severity
from app.services.quality_rules.engine import (
    DefectScoringInput,
    compute_bbox_iou,
    evaluate_quality_decision,
)


def _defect(
    *,
    defect_type: str = "scratch",
    source: DefectSource = DefectSource.KNOWN_MODEL,
    severity: Severity = Severity.MEDIUM,
    confidence: float | None = 0.85,
    anomaly_score: float | None = None,
    bbox: dict[str, float] | None = None,
) -> DefectScoringInput:
    return DefectScoringInput(
        defect_type=defect_type,
        source=source,
        severity=severity,
        confidence=confidence,
        anomaly_score=anomaly_score,
        bbox=bbox,
    )


def test_quality_engine_zero_defects_and_pass_boundary() -> None:
    rules = QualityRulesConfig()
    clean = evaluate_quality_decision(
        defects=[], inference_status="success", rules=rules, rule_version="v1"
    )
    assert clean.quality_score == 100.0
    assert clean.decision == Decision.PASS

    # 2 low defects (-10) => exact 90.0 boundary => PASS
    boundary_pass = evaluate_quality_decision(
        defects=[
            _defect(defect_type="blemish", severity=Severity.LOW, bbox={"x": 0.1, "y": 0.1, "width": 0.05, "height": 0.05}),
            _defect(defect_type="stain", severity=Severity.LOW, bbox={"x": 0.5, "y": 0.5, "width": 0.05, "height": 0.05}),
        ],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert boundary_pass.quality_score == 90.0
    assert boundary_pass.decision == Decision.PASS


def test_quality_engine_manual_review_band_and_fail_thresholds() -> None:
    rules = QualityRulesConfig()
    # 1 medium (-15) => 85.0 => MANUAL_REVIEW
    mr_mid = evaluate_quality_decision(
        defects=[_defect(severity=Severity.MEDIUM)],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert mr_mid.quality_score == 85.0
    assert mr_mid.decision == Decision.MANUAL_REVIEW

    # 2 medium (-30) => exact 70.0 lower bound => MANUAL_REVIEW
    mr_low = evaluate_quality_decision(
        defects=[
            _defect(bbox={"x": 0.1, "y": 0.1, "width": 0.05, "height": 0.05}),
            _defect(bbox={"x": 0.6, "y": 0.6, "width": 0.05, "height": 0.05}),
        ],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert mr_low.quality_score == 70.0
    assert mr_low.decision == Decision.MANUAL_REVIEW

    # 1 medium + 1 high (-45) => 55.0 < 70.0 => FAIL
    fail_res = evaluate_quality_decision(
        defects=[
            _defect(severity=Severity.MEDIUM, bbox={"x": 0.1, "y": 0.1, "width": 0.05, "height": 0.05}),
            _defect(defect_type="dent", severity=Severity.HIGH, bbox={"x": 0.5, "y": 0.5, "width": 0.1, "height": 0.1}),
        ],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert fail_res.quality_score == 55.0
    assert fail_res.decision == Decision.FAIL


def test_quality_engine_critical_override_caps_and_iou_deduplication() -> None:
    rules = QualityRulesConfig(
        severity_penalties=SeverityPenaltiesConfig(low=5.0, medium=15.0, high=50.0, critical=100.0),
        per_defect_max_penalty=40.0,
        max_total_penalty_per_type=60.0,
        deduplication_iou_threshold=0.5,
        critical_defect_types=["crack", "hole"],
    )

    # Critical defect forces FAIL even if single penalty alone or overridden
    critical = evaluate_quality_decision(
        defects=[_defect(defect_type="crack", severity=Severity.CRITICAL)],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert critical.decision == Decision.FAIL
    assert critical.quality_score == 0.0
    assert "critical_defect_detected" in critical.score_breakdown["decision_reasons"]

    # High penalty (50) is capped at per_defect_max_penalty (40)
    capped_single = evaluate_quality_decision(
        defects=[_defect(defect_type="dent", severity=Severity.HIGH)],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert capped_single.quality_score == 60.0

    # 5 non-overlapping scratches (5 * 15 = 75) capped at max_total_penalty_per_type=60 => score 40
    many_scratches = [
        _defect(defect_type="scratch", severity=Severity.MEDIUM, bbox={"x": i * 0.18, "y": 0.1, "width": 0.1, "height": 0.1})
        for i in range(5)
    ]
    capped_type = evaluate_quality_decision(
        defects=many_scratches,
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert capped_type.quality_score == 40.0

    # Two identical overlapping boxes (IoU = 1.0) deduplicate to 1 penalty (-15 => 85.0)
    box = {"x": 0.2, "y": 0.2, "width": 0.3, "height": 0.3}
    assert compute_bbox_iou(box, box) == pytest.approx(1.0)
    deduped = evaluate_quality_decision(
        defects=[
            _defect(defect_type="scratch", severity=Severity.MEDIUM, confidence=0.6, bbox=box),
            _defect(defect_type="scratch", severity=Severity.MEDIUM, confidence=0.9, bbox=box),
        ],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert deduped.quality_score == 85.0
    assert len(deduped.kept_indices) == 1
    assert len(deduped.score_breakdown["deduplicated_overlaps"]) == 1


def test_quality_engine_unknown_anomaly_low_conf_and_unavailable_trigger_manual_review() -> None:
    rules = QualityRulesConfig()

    anom = evaluate_quality_decision(
        defects=[
            _defect(
                defect_type="Unknown anomaly",
                source=DefectSource.ANOMALY_MODEL,
                severity=Severity.LOW,
                confidence=None,
                anomaly_score=0.72,
            )
        ],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert anom.decision == Decision.MANUAL_REVIEW
    assert "unresolved_unknown_anomaly" in anom.score_breakdown["decision_reasons"]

    low_conf = evaluate_quality_decision(
        defects=[_defect(defect_type="dent", severity=Severity.LOW, confidence=0.35)],
        inference_status="success",
        rules=rules,
        rule_version="v1",
    )
    assert low_conf.decision == Decision.MANUAL_REVIEW
    assert "low_model_confidence" in low_conf.score_breakdown["decision_reasons"]

    unavailable = evaluate_quality_decision(
        defects=[],
        inference_status="unavailable",
        rules=rules,
        rule_version="v1",
    )
    assert unavailable.quality_score == 100.0
    assert unavailable.decision == Decision.MANUAL_REVIEW

    partial = evaluate_quality_decision(
        defects=[],
        inference_status="partial",
        rules=rules,
        rule_version="v1",
    )
    assert partial.decision == Decision.MANUAL_REVIEW


def test_measurement_separates_pixel_area_from_calibrated_mm2_and_severity() -> None:
    bbox = NormalizedBBox(x=0.1, y=0.2, width=0.5, height=0.2)
    uncal = measure_defect_area(image_width=100, image_height=100, bbox=bbox, product_criteria={})
    assert uncal.affected_area_px == 1000.0
    assert uncal.affected_area_ratio == pytest.approx(0.1)
    assert uncal.affected_area_mm2 is None
    assert uncal.calibration_missing is True
    assert "Physical area unavailable: camera calibration missing" in uncal.warnings

    cal = measure_defect_area(
        image_width=100,
        image_height=100,
        bbox=bbox,
        mask_pixel_count=500,
        product_criteria={"camera_calibration": {"calibrated": True, "mm_per_px": 0.2}},
    )
    assert cal.affected_area_px == 500.0
    assert cal.area_method == "segmentation_mask"
    assert cal.affected_area_mm2 == pytest.approx(20.0)
    assert cal.warnings == []

    assert (
        classify_defect_severity(
            defect_type="crack",
            source=DefectSource.KNOWN_MODEL,
            area_ratio=0.001,
            confidence=0.9,
            anomaly_score=None,
            critical_defect_types=["crack", "hole"],
        )
        == Severity.CRITICAL
    )
    assert (
        classify_defect_severity(
            defect_type="Unknown anomaly",
            source=DefectSource.ANOMALY_MODEL,
            area_ratio=0.01,
            confidence=None,
            anomaly_score=0.88,
            critical_defect_types=["crack"],
        )
        == Severity.HIGH
    )


def test_preprocessing_exif_transpose_and_corrupt_rejection() -> None:
    # Build 20x10 RGB image with EXIF Orientation=6 (90 CW rotation -> should transpose to 10x20).
    img = Image.new("RGB", (20, 10), color=(255, 0, 0))
    exif = img.getexif()
    exif[274] = 6
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif)

    pre = preprocess_image_bytes(buf.getvalue())
    assert (pre.width, pre.height) == (10, 20)
    assert pre.rgb_array.shape == (20, 10, 3)

    with pytest.raises(AppError) as exc_info:
        preprocess_image_bytes(b"corrupt")
    assert exc_info.value.status_code == 400
    assert exc_info.value.code == "MALFORMED_IMAGE"
