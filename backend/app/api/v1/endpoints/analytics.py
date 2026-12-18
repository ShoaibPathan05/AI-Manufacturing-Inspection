"""Defect Analytics and Predictive Quality endpoints (BE-19, BE-20, OQ-06)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from app.api.deps import CurrentContextDep, DBSession, RequestIdDep
from app.schemas.analytics import DefectAnalyticsOut, PredictiveQualityOut
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.services.analytics import service as analytics_service
from app.services.prediction import service as prediction_service

router = APIRouter(prefix="/analytics", tags=["Analytics & Prediction"])


@router.get(
    "/defects",
    response_model=ApiEnvelope[DefectAnalyticsOut],
    summary="Retrieve filtered defect trends, severity breakdown, and batch/line comparisons",
)
def defect_analytics(
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
    date_from: Annotated[datetime | None, Query()] = None,
    date_to: Annotated[datetime | None, Query()] = None,
    product_id: Annotated[uuid.UUID | None, Query()] = None,
    batch_id: Annotated[uuid.UUID | None, Query()] = None,
    production_line_id: Annotated[uuid.UUID | None, Query()] = None,
    granularity: Annotated[Literal["day", "week"], Query()] = "day",
) -> ApiEnvelope[DefectAnalyticsOut]:
    data = analytics_service.get_defect_analytics(
        db,
        ctx=ctx,
        date_from=date_from,
        date_to=date_to,
        product_id=product_id,
        batch_id=batch_id,
        production_line_id=production_line_id,
        granularity=granularity,
    )
    return ApiEnvelope(data=data, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/predictive-quality",
    response_model=ApiEnvelope[PredictiveQualityOut],
    summary="Retrieve predictive defect risk trend or insufficient_data state",
)
def predictive_quality(
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
    product_id: Annotated[uuid.UUID | None, Query()] = None,
    production_line_id: Annotated[uuid.UUID | None, Query()] = None,
    forecast_window_days: Annotated[int, Query(ge=1, le=90)] = 7,
) -> ApiEnvelope[PredictiveQualityOut]:
    data = prediction_service.compute_predictive_quality(
        db,
        ctx=ctx,
        product_id=product_id,
        production_line_id=production_line_id,
        forecast_window_days=forecast_window_days,
    )
    return ApiEnvelope(data=data, meta=ResponseMeta(request_id=request_id))
