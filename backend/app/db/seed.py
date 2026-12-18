"""Idempotent development/demo seed script (no fake inspection predictions)."""

from __future__ import annotations

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import get_session_factory
from app.models.batch import Batch
from app.models.enums import ReferenceProfileStatus
from app.models.factory import Factory, User
from app.models.product import Product
from app.models.quality_rule import QualityRuleVersion

logger = logging.getLogger(__name__)

DEMO_FACTORY_ID = uuid.UUID("11111111-1111-4111-8111-111111111111")
DEMO_ADMIN_ID = uuid.UUID("22222222-2222-4222-8222-222222222222")
DEMO_PRODUCT_A_ID = uuid.UUID("33333333-3333-4333-8333-333333333331")
DEMO_PRODUCT_B_ID = uuid.UUID("33333333-3333-4333-8333-333333333332")
DEMO_BATCH_ID = uuid.UUID("44444444-4444-4444-8444-444444444441")

DEFAULT_DEMO_RULES = {
    "pass_min_score": 90.0,
    "manual_review_min_score": 70.0,
    "severity_penalties": {
        "low": 5.0,
        "medium": 15.0,
        "high": 30.0,
        "critical": 100.0,
    },
    "per_defect_max_penalty": 40.0,
    "max_total_penalty_per_type": 60.0,
    "deduplication_iou_threshold": 0.5,
    "critical_defect_types": ["crack", "hole"],
    "fail_on_critical_defect": True,
    "manual_review_on_unknown_anomaly": True,
    "manual_review_min_confidence": 0.5,
    "is_demo_default": True,
    "note": "Demo defaults only; factory admin must configure production thresholds.",
}


def seed_development_data(db: Session) -> dict[str, int]:
    """Insert clearly labeled demo factory, user, rule version, products, and batch idempotently."""
    settings = get_settings()
    created_counts = {
        "factories": 0,
        "users": 0,
        "quality_rule_versions": 0,
        "products": 0,
        "batches": 0,
    }

    try:
        factory = db.scalar(select(Factory).where(Factory.id == DEMO_FACTORY_ID))
        if factory is None:
            factory = Factory(
                id=DEMO_FACTORY_ID,
                name=settings.DEFAULT_FACTORY_NAME,
                settings={"demo_mode": True},
            )
            db.add(factory)
            created_counts["factories"] += 1
            # Flush in FK dependency order because these demo rows are linked only by IDs.
            db.flush()

        admin_user = db.scalar(select(User).where(User.id == DEMO_ADMIN_ID))
        if admin_user is None:
            admin_user = User(
                id=DEMO_ADMIN_ID,
                factory_id=DEMO_FACTORY_ID,
                name="Demo Quality Admin",
                email="demo-admin@example.local",
                role="admin",
                active=True,
            )
            db.add(admin_user)
            created_counts["users"] += 1
            db.flush()

        rule_v1 = db.scalar(
            select(QualityRuleVersion).where(
                QualityRuleVersion.factory_id == DEMO_FACTORY_ID,
                QualityRuleVersion.version == "v1",
            )
        )
        if rule_v1 is None:
            rule_v1 = QualityRuleVersion(
                factory_id=DEMO_FACTORY_ID,
                version="v1",
                rules=DEFAULT_DEMO_RULES,
                created_by=DEMO_ADMIN_ID,
            )
            db.add(rule_v1)
            created_counts["quality_rule_versions"] += 1
            db.flush()

        demo_products = [
            (
                DEMO_PRODUCT_A_ID,
                "DEMO-PLATE-001",
                "Demo Steel Plate A1",
                "metal_sheet",
                "Development sample product profile (no reference profile built yet).",
            ),
            (
                DEMO_PRODUCT_B_ID,
                "DEMO-HOUSING-002",
                "Demo Aluminum Housing B2",
                "casing",
                "Development sample product profile (no reference profile built yet).",
            ),
        ]
        for prod_id, code, name, category, desc in demo_products:
            existing = db.scalar(
                select(Product).where(
                    Product.factory_id == DEMO_FACTORY_ID,
                    Product.product_code == code,
                )
            )
            if existing is None:
                db.add(
                    Product(
                        id=prod_id,
                        factory_id=DEMO_FACTORY_ID,
                        product_code=code,
                        name=name,
                        category=category,
                        description=desc,
                        inspection_criteria={"demo_sample": True},
                        reference_profile_status=ReferenceProfileStatus.NOT_READY,
                        active=True,
                    )
                )
                created_counts["products"] += 1
        if created_counts["products"]:
            db.flush()

        batch = db.scalar(
            select(Batch).where(
                Batch.factory_id == DEMO_FACTORY_ID,
                Batch.batch_code == "DEMO-BATCH-2026-01",
            )
        )
        if batch is None:
            db.add(
                Batch(
                    id=DEMO_BATCH_ID,
                    factory_id=DEMO_FACTORY_ID,
                    product_id=DEMO_PRODUCT_A_ID,
                    batch_code="DEMO-BATCH-2026-01",
                    planned_quantity=25,
                    status="active",
                )
            )
            created_counts["batches"] += 1

        db.commit()
    except Exception:
        db.rollback()
        raise
    return created_counts


def main() -> None:
    """CLI entrypoint for seeding development data."""
    settings = get_settings()
    configure_logging(settings.LOG_LEVEL)
    session_factory = get_session_factory()
    with session_factory() as session:
        counts = seed_development_data(session)
    logger.info("Development seed completed: %s", counts)


if __name__ == "__main__":
    main()
