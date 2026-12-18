"""Service layer for reading and versioning Quality Rules (OQ-07)."""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone

from typing import Any

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import CurrentContext, ensure_demo_scope_rows
from app.db.base import utc_now
from app.repositories import quality_rule_repo
from app.schemas.quality_rules import (
    QualityRulesConfig,
    QualityRulesOut,
    QualityRulesPatchRequest,
    normalize_rules_dict,
)

_VERSION_NUM_RE = re.compile(r"^v(\d+)$", re.IGNORECASE)


def _next_version_label(existing_versions: list[str]) -> str:
    max_num = 0
    for ver in existing_versions:
        match = _VERSION_NUM_RE.match(ver.strip())
        if match:
            max_num = max(max_num, int(match.group(1)))
    return f"v{max_num + 1}"


def get_active_rules_config(db: Session, *, factory_id: uuid.UUID) -> tuple[str, QualityRulesConfig]:
    """Return active (version, QualityRulesConfig), falling back cleanly to config defaults."""
    latest = quality_rule_repo.get_latest_rule_version(db, factory_id=factory_id)
    if latest is not None:
        return latest.version, normalize_rules_dict(latest.rules)

    settings = get_settings()
    defaults = QualityRulesConfig(
        pass_min_score=settings.DEFAULT_PASS_SCORE_MIN,
        manual_review_min_score=settings.DEFAULT_MANUAL_REVIEW_SCORE_MIN,
        is_demo_default=True,
    )
    return settings.DEFAULT_QUALITY_RULE_VERSION, defaults


def get_effective_rules_for_product(
    db: Session,
    *,
    factory_id: uuid.UUID,
    product_criteria: dict[str, Any] | None = None,
) -> tuple[str, QualityRulesConfig]:
    """Merge optional product-specific quality_rules overrides cleanly over factory rules."""
    base_version, base_cfg = get_active_rules_config(db, factory_id=factory_id)
    if not isinstance(product_criteria, dict):
        return base_version, base_cfg
    override = product_criteria.get("quality_rules")
    if not isinstance(override, dict) or not override:
        return base_version, base_cfg

    merged = base_cfg.model_dump()
    if isinstance(override.get("severity_penalties"), dict):
        merged["severity_penalties"] = {
            **merged["severity_penalties"],
            **override["severity_penalties"],
        }
    for key, val in override.items():
        if key != "severity_penalties":
            merged[key] = val
    try:
        validated = QualityRulesConfig.model_validate(merged)
    except ValidationError:
        return base_version, base_cfg
    return f"{base_version}+product", validated


def get_quality_rules(db: Session, *, ctx: CurrentContext) -> QualityRulesOut:
    """Return active quality rule version DTO without fabricating DB rows on read."""
    latest = quality_rule_repo.get_latest_rule_version(db, factory_id=ctx.factory_id)
    if latest is not None:
        return QualityRulesOut(
            id=latest.id,
            version=latest.version,
            active_from=latest.active_from,
            created_by=latest.created_by,
            rules=normalize_rules_dict(latest.rules),
        )

    settings = get_settings()
    return QualityRulesOut(
        id=None,
        version=settings.DEFAULT_QUALITY_RULE_VERSION,
        active_from=datetime.now(timezone.utc),
        created_by=None,
        rules=QualityRulesConfig(
            pass_min_score=settings.DEFAULT_PASS_SCORE_MIN,
            manual_review_min_score=settings.DEFAULT_MANUAL_REVIEW_SCORE_MIN,
            is_demo_default=True,
            note="Runtime demo defaults active; no persisted factory override created yet.",
        ),
    )


def update_quality_rules(
    db: Session,
    *,
    ctx: CurrentContext,
    payload: QualityRulesPatchRequest,
) -> QualityRulesOut:
    """Create a new versioned QualityRuleVersion row without mutating historical versions."""
    ensure_demo_scope_rows(db, ctx)
    existing_rows = quality_rule_repo.list_rule_versions(db, factory_id=ctx.factory_id)

    prev_ts: datetime | None = None
    if not existing_rows:
        _, base_cfg = get_active_rules_config(db, factory_id=ctx.factory_id)
        base_dict = base_cfg.model_dump()
        next_version = "v2" if base_cfg else "v1"
        # Seed v1 snapshot before recording v2 override so audit trail remains complete.
        v1_row = quality_rule_repo.create_rule_version(
            db,
            factory_id=ctx.factory_id,
            version="v1",
            rules=base_dict,
            created_by=ctx.user_id,
        )
        prev_ts = v1_row.active_from
    else:
        base_dict = normalize_rules_dict(existing_rows[0].rules).model_dump()
        next_version = _next_version_label([row.version for row in existing_rows])
        prev_ts = existing_rows[0].active_from

    merged = {**base_dict, **payload.rules}
    if isinstance(payload.rules.get("severity_penalties"), dict):
        merged["severity_penalties"] = {
            **base_dict["severity_penalties"],
            **payload.rules["severity_penalties"],
        }
    if "is_demo_default" not in payload.rules:
        merged["is_demo_default"] = False

    try:
        validated = QualityRulesConfig.model_validate(merged)
    except ValidationError as exc:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="Quality rule configuration failed validation.",
            details=[{"loc": list(e.get("loc", ())), "msg": e.get("msg", "")} for e in exc.errors()],
        ) from exc

    created = quality_rule_repo.create_rule_version(
        db,
        factory_id=ctx.factory_id,
        version=next_version,
        rules=validated.model_dump(),
        created_by=ctx.user_id,
    )
    now_ts = utc_now()
    if prev_ts is not None and now_ts <= prev_ts:
        now_ts = prev_ts + timedelta(milliseconds=1)
    created.active_from = now_ts
    db.commit()
    db.refresh(created)

    return QualityRulesOut(
        id=created.id,
        version=created.version,
        active_from=created.active_from,
        created_by=created.created_by,
        rules=normalize_rules_dict(created.rules),
    )
