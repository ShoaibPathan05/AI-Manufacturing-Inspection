"""Settings endpoints for versioned Quality Rules (OQ-07)."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import (
    CurrentContextDep,
    DBSession,
    RequestIdDep,
    SupervisorContextDep,
)
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.schemas.quality_rules import QualityRulesOut, QualityRulesPatchRequest
from app.services.quality_rules import service as quality_rule_service

router = APIRouter(prefix="/settings", tags=["Settings"])


@router.get(
    "/quality-rules",
    response_model=ApiEnvelope[QualityRulesOut],
    summary="Retrieve active factory quality rule thresholds and penalties",
)
def get_quality_rules(
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[QualityRulesOut]:
    rules = quality_rule_service.get_quality_rules(db, ctx=ctx)
    return ApiEnvelope(data=rules, meta=ResponseMeta(request_id=request_id))


@router.patch(
    "/quality-rules",
    response_model=ApiEnvelope[QualityRulesOut],
    summary="Create a new versioned quality rule configuration (admin/supervisor)",
)
def patch_quality_rules(
    payload: QualityRulesPatchRequest,
    db: DBSession,
    ctx: SupervisorContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[QualityRulesOut]:
    updated = quality_rule_service.update_quality_rules(db, ctx=ctx, payload=payload)
    return ApiEnvelope(data=updated, meta=ResponseMeta(request_id=request_id))
