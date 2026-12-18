"""Predictive Quality service using time-aware rolling baselines with strict sufficiency gates."""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import datetime, timezone

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.security import CurrentContext
from app.models.enums import InspectionStatus
from app.models.inspection import Inspection
from app.schemas.analytics import (
    PredictiveQualityOut,
    TrainingDataRangeOut,
    UncertaintyIntervalOut,
)

MIN_REQUIRED_INSPECTIONS = 10
MIN_REQUIRED_DISTINCT_DAYS = 3


def compute_predictive_quality(
    db: Session,
    *,
    ctx: CurrentContext,
    product_id: uuid.UUID | None = None,
    production_line_id: uuid.UUID | None = None,
    forecast_window_days: int = 7,
) -> PredictiveQualityOut:
    """Estimate short-term defect risk trend using chronological splits without leaking future data."""
    now = datetime.now(timezone.utc)
    forecast_label = f"next_{forecast_window_days}_days"

    stmt = (
        select(Inspection)
        .options(selectinload(Inspection.defects))
        .where(
            Inspection.factory_id == ctx.factory_id,
            Inspection.status == InspectionStatus.COMPLETED,
        )
    )
    if product_id is not None:
        stmt = stmt.where(Inspection.product_id == product_id)
    if production_line_id is not None:
        stmt = stmt.where(Inspection.production_line_id == production_line_id)
    stmt = stmt.order_by(Inspection.created_at.asc())

    rows = list(db.scalars(stmt).all())
    sample_count = len(rows)

    day_buckets: dict[str, list[Inspection]] = defaultdict(list)
    for row in rows:
        day_key = row.created_at.astimezone(timezone.utc).date().isoformat()
        day_buckets[day_key].append(row)

    distinct_days = len(day_buckets)
    if sample_count < MIN_REQUIRED_INSPECTIONS or distinct_days < MIN_REQUIRED_DISTINCT_DAYS:
        warnings = [
            f"Insufficient historical data: found {sample_count} completed inspections across "
            f"{distinct_days} UTC day(s); at least {MIN_REQUIRED_INSPECTIONS} inspections across "
            f"{MIN_REQUIRED_DISTINCT_DAYS} distinct days are required."
        ]
        return PredictiveQualityOut(
            status="insufficient_data",
            forecast_window=forecast_label,
            risk_level=None,
            predicted_defect_rate=None,
            uncertainty=None,
            training_data_range=(
                TrainingDataRangeOut(start=rows[0].created_at, end=rows[-1].created_at)
                if rows
                else None
            ),
            sample_count=sample_count,
            minimum_required_samples=MIN_REQUIRED_INSPECTIONS,
            model_version=None,
            generated_at=now,
            warnings=warnings,
            limitations=[
                "Predictive forecasts remain unavailable until sufficient time-series history accumulates.",
                "Never trigger automated line stops from predictive analytics.",
            ],
        )

    ordered_days = sorted(day_buckets.keys())
    daily_rates: list[float] = []
    for key in ordered_days:
        items = day_buckets[key]
        defective_count = sum(1 for item in items if len(item.defects) > 0)
        daily_rates.append((defective_count / len(items)) * 100.0)

    # Strict time-aware split: fit trend on earlier portion, evaluate prediction error on holdout tail.
    split_idx = max(2, min(len(daily_rates) - 1, int(len(daily_rates) * 0.7)))
    train_y = np.asarray(daily_rates[:split_idx], dtype=float)
    val_y = np.asarray(daily_rates[split_idx:], dtype=float)
    train_x = np.arange(len(train_y), dtype=float)

    slope, intercept = np.polyfit(train_x, train_y, 1) if len(train_y) >= 2 else (0.0, float(train_y[0]))
    val_x = np.arange(split_idx, len(daily_rates), dtype=float)
    val_preds = np.clip(slope * val_x + intercept, 0.0, 100.0)
    val_errors = np.abs(val_y - val_preds)
    val_mae = float(np.mean(val_errors)) if len(val_errors) > 0 else float(np.std(train_y))

    # Refit chronologically up to present day to project next window midpoint.
    all_x = np.arange(len(daily_rates), dtype=float)
    all_y = np.asarray(daily_rates, dtype=float)
    full_slope, full_intercept = np.polyfit(all_x, all_y, 1)
    horizon_step = float(len(daily_rates)) + min(3.0, forecast_window_days / 2.0)
    trend_pred = float(full_slope * horizon_step + full_intercept)
    rolling_tail = float(np.mean(all_y[-min(3, len(all_y)) :]))

    # Blend linear trend conservatively with recent rolling baseline to avoid extreme extrapolation.
    predicted_rate = round(float(np.clip(0.5 * trend_pred + 0.5 * rolling_tail, 0.0, 100.0)), 2)
    margin = round(max(2.0, 1.96 * max(val_mae, float(np.std(all_y)))), 2)
    lower_bound = round(max(0.0, predicted_rate - margin), 2)
    upper_bound = round(min(100.0, predicted_rate + margin), 2)

    if predicted_rate >= 25.0:
        risk_level = "high"
    elif predicted_rate >= 10.0:
        risk_level = "medium"
    else:
        risk_level = "low"

    warnings: list[str] = []
    if sample_count < 30:
        warnings.append(
            f"Small historical sample size ({sample_count} inspections); uncertainty interval is wide."
        )

    return PredictiveQualityOut(
        status="available",
        forecast_window=forecast_label,
        risk_level=risk_level,
        predicted_defect_rate=predicted_rate,
        uncertainty=UncertaintyIntervalOut(
            lower_bound=lower_bound,
            upper_bound=upper_bound,
            method="time_split_rolling_trend_ci95",
        ),
        training_data_range=TrainingDataRangeOut(start=rows[0].created_at, end=rows[-1].created_at),
        sample_count=sample_count,
        minimum_required_samples=MIN_REQUIRED_INSPECTIONS,
        model_version="rolling-time-baseline-v1",
        generated_at=now,
        warnings=warnings,
        limitations=[
            "Estimates are statistical associations from historical inspection outcomes, not physical wear measurements.",
            "Requires human supervisor verification; never triggers automated machine/line stops.",
        ],
    )
