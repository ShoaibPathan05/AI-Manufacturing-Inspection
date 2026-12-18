"""Empirical root-cause association service (never synthesizes sensor data)."""

from __future__ import annotations

import statistics
import uuid
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import AppError
from app.core.security import CurrentContext
from app.models.enums import Decision, InspectionStatus
from app.models.inspection import Inspection
from app.models.line_machine import Machine, ProductionLine, SensorReading
from app.repositories import inspection_repo
from app.schemas.analytics import ContributingFactorOut, RootCauseOut

_MIN_SENSOR_READINGS = 3
_MIN_COHORT_INSPECTIONS = 3


def analyze_root_cause(
    db: Session,
    *,
    ctx: CurrentContext,
    inspection_id: uuid.UUID,
) -> RootCauseOut:
    """Rank possible contributing factors from joined telemetry and cohort inspection history."""
    inspection = inspection_repo.get_inspection(
        db, factory_id=ctx.factory_id, inspection_id=inspection_id, with_details=True
    )
    if inspection is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Inspection record not found.",
        )

    factors: list[ContributingFactorOut] = []
    missing_data: list[str] = []
    warnings: list[str] = []

    ref_time = inspection.created_at
    recent_start = ref_time - timedelta(hours=2)
    baseline_start = ref_time - timedelta(days=7)

    # 1. Machine & sensor telemetry association (if production_line_id links to machines & readings)
    sensor_found = False
    if inspection.production_line_id is None:
        missing_data.append("production_line_id")
        warnings.append(
            "Inspection has no linked production_line_id; machine telemetry cannot be correlated."
        )
    else:
        machines = list(
            db.scalars(
                select(Machine).where(Machine.production_line_id == inspection.production_line_id)
            ).all()
        )
        if not machines:
            missing_data.append("machine_metadata")
            warnings.append("No machines registered for the linked production line.")
        else:
            machine_ids = [m.id for m in machines]
            machine_by_id = {m.id: m for m in machines}
            readings = list(
                db.scalars(
                    select(SensorReading).where(
                        SensorReading.machine_id.in_(machine_ids),
                        SensorReading.recorded_at >= baseline_start,
                        SensorReading.recorded_at <= ref_time,
                    )
                ).all()
            )
            if not readings:
                missing_data.append("sensor_readings")
                warnings.append("No machine sensor_readings recorded in the 7-day baseline window.")
            else:
                sensor_found = True
                by_metric: dict[tuple[uuid.UUID, str, str], list[SensorReading]] = {}
                for row in readings:
                    key = (row.machine_id, row.metric_name, row.unit)
                    by_metric.setdefault(key, []).append(row)

                for (m_id, metric, unit), group in by_metric.items():
                    recent_vals = [r.numeric_value for r in group if r.recorded_at >= recent_start]
                    base_vals = [r.numeric_value for r in group if r.recorded_at < recent_start]
                    if len(recent_vals) < 1 or len(base_vals) < _MIN_SENSOR_READINGS:
                        continue
                    obs_mean = statistics.fmean(recent_vals)
                    base_mean = statistics.fmean(base_vals)
                    base_std = statistics.pstdev(base_vals) if len(base_vals) > 1 else 0.0
                    if base_mean == 0.0 and base_std == 0.0:
                        continue
                    rel_delta = abs(obs_mean - base_mean) / max(abs(base_mean), 1e-6)
                    z_score = abs(obs_mean - base_mean) / max(base_std, max(abs(base_mean) * 0.05, 1e-6))
                    if rel_delta >= 0.10 or z_score >= 1.5:
                        machine = machine_by_id[m_id]
                        strength = round(min(0.95, max(0.25, z_score / 4.0)), 3)
                        coverage = round(min(1.0, len(group) / 20.0), 3)
                        factors.append(
                            ContributingFactorOut(
                                factor_type="machine_sensor",
                                factor_id=str(m_id),
                                factor_name=f"{machine.name} — {metric}",
                                observed_value=f"{round(obs_mean, 2)} {unit}",
                                baseline_value=f"{round(base_mean, 2)} {unit}",
                                time_window="2h pre-inspection vs 7d baseline",
                                supporting_inspection_count=1,
                                data_coverage=coverage,
                                confidence_or_strength=strength,
                                explanation=(
                                    f"Observed {metric} average ({round(obs_mean, 2)} {unit}) shifted "
                                    f"from historical baseline ({round(base_mean, 2)} {unit})."
                                ),
                                recommended_check=(
                                    f"Inspect {machine.machine_type} '{machine.name}' calibration and "
                                    f"{metric} stability before continuing production."
                                ),
                            )
                        )

    # 2. Historical cohort associations (same batch / same production line vs factory baseline)
    completed_for_product = list(
        db.scalars(
            select(Inspection)
            .options(selectinload(Inspection.defects))
            .where(
                Inspection.factory_id == ctx.factory_id,
                Inspection.product_id == inspection.product_id,
                Inspection.status == InspectionStatus.COMPLETED,
            )
        ).all()
    )

    if len(completed_for_product) >= _MIN_COHORT_INSPECTIONS:
        baseline_non_pass = sum(
            1 for item in completed_for_product if item.decision in {Decision.FAIL, Decision.MANUAL_REVIEW}
        )
        baseline_rate = baseline_non_pass / len(completed_for_product)

        if inspection.batch_id is not None:
            batch_rows = [item for item in completed_for_product if item.batch_id == inspection.batch_id]
            if len(batch_rows) >= _MIN_COHORT_INSPECTIONS:
                batch_issues = sum(
                    1 for item in batch_rows if item.decision in {Decision.FAIL, Decision.MANUAL_REVIEW}
                )
                batch_rate = batch_issues / len(batch_rows)
                if batch_rate > baseline_rate and batch_issues >= 2:
                    strength = round(min(0.90, max(0.30, (batch_rate - baseline_rate) + 0.25)), 3)
                    factors.append(
                        ContributingFactorOut(
                            factor_type="batch_cohort",
                            factor_id=str(inspection.batch_id),
                            factor_name="Elevated defect/review rate in current production batch",
                            observed_value=f"{round(batch_rate * 100.0, 1)}% non-PASS",
                            baseline_value=f"{round(baseline_rate * 100.0, 1)}% product baseline",
                            time_window="Current batch lifetime",
                            supporting_inspection_count=batch_issues,
                            data_coverage=round(min(1.0, len(batch_rows) / 10.0), 3),
                            confidence_or_strength=strength,
                            explanation=(
                                f"{batch_issues} of {len(batch_rows)} completed inspections in this batch "
                                "had defects or required review, exceeding product baseline."
                            ),
                            recommended_check="Audit raw material lot and tooling wear for this production batch.",
                        )
                    )

        if inspection.production_line_id is not None:
            line_rows = [
                item
                for item in completed_for_product
                if item.production_line_id == inspection.production_line_id
            ]
            if len(line_rows) >= _MIN_COHORT_INSPECTIONS:
                line_issues = sum(
                    1 for item in line_rows if item.decision in {Decision.FAIL, Decision.MANUAL_REVIEW}
                )
                line_rate = line_issues / len(line_rows)
                if line_rate > baseline_rate and line_issues >= 2:
                    line_obj = db.scalar(
                        select(ProductionLine).where(ProductionLine.id == inspection.production_line_id)
                    )
                    line_label = line_obj.name if line_obj else str(inspection.production_line_id)
                    strength = round(min(0.90, max(0.30, (line_rate - baseline_rate) + 0.20)), 3)
                    factors.append(
                        ContributingFactorOut(
                            factor_type="production_line",
                            factor_id=str(inspection.production_line_id),
                            factor_name=f"Production Line {line_label}",
                            observed_value=f"{round(line_rate * 100.0, 1)}% non-PASS",
                            baseline_value=f"{round(baseline_rate * 100.0, 1)}% product baseline",
                            time_window="All completed inspections on line",
                            supporting_inspection_count=line_issues,
                            data_coverage=round(min(1.0, len(line_rows) / 10.0), 3),
                            confidence_or_strength=strength,
                            explanation=(
                                f"{line_issues} of {len(line_rows)} completed inspections on line "
                                f"'{line_label}' recorded FAIL/MANUAL_REVIEW."
                            ),
                            recommended_check="Inspect line alignment, fixtures, and station lighting conditions.",
                        )
                    )
    else:
        missing_data.append("historical_cohort_inspections")
        warnings.append(
            f"Fewer than {_MIN_COHORT_INSPECTIONS} completed inspections exist for historical cohort comparison."
        )

    factors.sort(key=lambda f: f.confidence_or_strength, reverse=True)
    if not factors:
        if not sensor_found and "sensor_readings" not in missing_data and "production_line_id" not in missing_data:
            missing_data.append("sufficient_sensor_and_cohort_data")
        return RootCauseOut(
            inspection_id=inspection.id,
            status="insufficient_data",
            possible_contributing_factors=[],
            missing_data=missing_data,
            warnings=warnings,
            explanation=(
                "Insufficient machine telemetry or historical comparison data is available to rank "
                "possible contributing factors. Missing signals: "
                + (", ".join(missing_data) if missing_data else "no deviating factors observed")
                + "."
            ),
        )

    return RootCauseOut(
        inspection_id=inspection.id,
        status="available",
        possible_contributing_factors=factors,
        missing_data=missing_data,
        warnings=warnings,
        explanation=(
            "Ranked empirical associations flagged as possible contributing factors only; "
            "human root-cause verification is required before confirming causality."
        ),
    )
