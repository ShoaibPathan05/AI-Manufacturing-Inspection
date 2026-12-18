"""Root Cause endpoint (BE-18)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter

from app.api.deps import CurrentContextDep, DBSession, RequestIdDep
from app.schemas.analytics import RootCauseOut
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.services.root_cause import service as root_cause_service

router = APIRouter(prefix="/inspections", tags=["Root Cause"])


@router.get(
    "/{inspection_id}/root-cause",
    response_model=ApiEnvelope[RootCauseOut],
    summary="Analyze possible contributing factors or return insufficient_data",
)
def get_root_cause(
    inspection_id: uuid.UUID,
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[RootCauseOut]:
    result = root_cause_service.analyze_root_cause(
        db, ctx=ctx, inspection_id=inspection_id
    )
    return ApiEnvelope(data=result, meta=ResponseMeta(request_id=request_id))
