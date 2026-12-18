"""Repository for factory-scoped QualityRuleVersion queries."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.quality_rule import QualityRuleVersion


def list_rule_versions(
    db: Session,
    *,
    factory_id: uuid.UUID,
) -> list[QualityRuleVersion]:
    """Return quality rule versions newest first for the factory."""
    stmt = (
        select(QualityRuleVersion)
        .where(QualityRuleVersion.factory_id == factory_id)
        .order_by(QualityRuleVersion.active_from.desc(), QualityRuleVersion.version.desc())
    )
    return list(db.scalars(stmt).all())


def get_latest_rule_version(
    db: Session,
    *,
    factory_id: uuid.UUID,
) -> QualityRuleVersion | None:
    """Fetch the currently active quality rule version for a factory."""
    stmt = (
        select(QualityRuleVersion)
        .where(QualityRuleVersion.factory_id == factory_id)
        .order_by(QualityRuleVersion.active_from.desc(), QualityRuleVersion.version.desc())
        .limit(1)
    )
    return db.scalar(stmt)


def create_rule_version(
    db: Session,
    *,
    factory_id: uuid.UUID,
    version: str,
    rules: dict[str, Any],
    created_by: uuid.UUID | None,
) -> QualityRuleVersion:
    """Insert a new immutable QualityRuleVersion row."""
    row = QualityRuleVersion(
        factory_id=factory_id,
        version=version,
        rules=rules,
        created_by=created_by,
    )
    db.add(row)
    db.flush()
    return row
