"""Dashboard Overview endpoint (OQ-05 & BE-20)."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import CurrentContextDep, DBSession, RequestIdDep
from app.schemas.analytics import DashboardOverviewOut
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.services.analytics import service as analytics_service

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get(
    "/overview",
    response_model=ApiEnvelope[DashboardOverviewOut],
    summary="Retrieve factory-scoped dashboard KPIs, recent inspections, and trends",
)
def dashboard_overview(
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[DashboardOverviewOut]:
    overview = analytics_service.get_dashboard_overview(db, ctx=ctx)
    return ApiEnvelope(data=overview, meta=ResponseMeta(request_id=request_id))
