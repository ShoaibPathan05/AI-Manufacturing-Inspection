"""Factory-scoped SQL/UTC aggregation service for Dashboard Overview and Defect Analytics."""

from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.security import CurrentContext
from app.models.batch import Batch
from app.models.enums import Decision, Severity
from app.models.inspection import Inspection
from app.models.line_machine import Camera, ProductionLine
from app.schemas.analytics import (
    AnalyticsSummaryOut,
    BatchComparisonItemOut,
    BatchTrendItemOut,
    DashboardKpisOut,
    DashboardOverviewOut,
    DashboardRecentInspectionOut,
    DefectAnalyticsOut,
    DefectDistributionItemOut,
    DefectTrendPointOut,
    LineCameraSummaryOut,
    LineComparisonItemOut,
    LineSummaryItemOut,
    PassFailTrendPointOut,
    SeverityDistributionOut,
)


def _period_key(ts: datetime, granularity: Literal["day", "week"]) -> str:
    utc_date = ts.astimezone(timezone.utc).date()
    if granularity == "week":
        week_start = utc_date - timedelta(days=utc_date.weekday())
        return week_start.isoformat()
    return utc_date.isoformat()


def get_dashboard_overview(db: Session, *, ctx: CurrentContext) -> DashboardOverviewOut:
    """Compute factory-scoped Dashboard KPIs, recent inspections, trends, and line summary (OQ-05)."""
    inspections = list(
        db.scalars(
            select(Inspection)
            .options(
                selectinload(Inspection.product),
                selectinload(Inspection.defects),
                selectinload(Inspection.batch),
            )
            .where(Inspection.factory_id == ctx.factory_id)
            .order_by(Inspection.created_at.desc(), Inspection.id.asc())
        ).all()
    )

    total = len(inspections)
    pass_count = sum(1 for i in inspections if i.decision == Decision.PASS)
    fail_count = sum(1 for i in inspections if i.decision == Decision.FAIL)
    manual_count = sum(1 for i in inspections if i.decision == Decision.MANUAL_REVIEW)
    defective_inspections = sum(1 for i in inspections if len(i.defects) > 0)
    scored_values = [float(i.quality_score) for i in inspections if i.quality_score is not None]

    avg_score = round(sum(scored_values) / len(scored_values), 2) if scored_values else None
    pass_rate = round((pass_count / total) * 100.0, 2) if total > 0 else 0.0
    fail_rate = round((fail_count / total) * 100.0, 2) if total > 0 else 0.0
    defect_rate = round((defective_inspections / total) * 100.0, 2) if total > 0 else 0.0

    recent_items = [
        DashboardRecentInspectionOut(
            inspection_id=item.id,
            product_id=item.product_id,
            product_name=item.product.name if item.product else "",
            batch_id=item.batch_id,
            status=item.status,
            decision=item.decision,
            quality_score=item.quality_score,
            defect_count=len(item.defects),
            created_at=item.created_at,
        )
        for item in inspections[:10]
    ]

    defect_counts: Counter[str] = Counter()
    for item in inspections:
        for d in item.defects:
            defect_counts[d.defect_type] += 1
    total_defects = sum(defect_counts.values())
    defect_distribution = [
        DefectDistributionItemOut(
            defect_type=dtype,
            count=cnt,
            percentage=round((cnt / total_defects) * 100.0, 2) if total_defects > 0 else 0.0,
        )
        for dtype, cnt in defect_counts.most_common()
    ]

    batches = list(
        db.scalars(
            select(Batch)
            .where(Batch.factory_id == ctx.factory_id)
            .order_by(Batch.created_at.desc(), Batch.id.asc())
            .limit(10)
        ).all()
    )
    insp_by_batch: dict[uuid.UUID, list[Inspection]] = defaultdict(list)
    for item in inspections:
        if item.batch_id is not None:
            insp_by_batch[item.batch_id].append(item)

    batch_trend: list[BatchTrendItemOut] = []
    for batch in batches:
        b_insps = insp_by_batch.get(batch.id, [])
        b_total = len(b_insps)
        b_pass = sum(1 for x in b_insps if x.decision == Decision.PASS)
        b_scores = [float(x.quality_score) for x in b_insps if x.quality_score is not None]
        batch_trend.append(
            BatchTrendItemOut(
                batch_id=batch.id,
                batch_code=batch.batch_code,
                total_inspections=b_total,
                pass_rate=round((b_pass / b_total) * 100.0, 2) if b_total > 0 else 0.0,
                average_quality_score=round(sum(b_scores) / len(b_scores), 2) if b_scores else None,
            )
        )

    lines = list(
        db.scalars(
            select(ProductionLine)
            .where(ProductionLine.factory_id == ctx.factory_id)
            .order_by(ProductionLine.name.asc())
        ).all()
    )
    line_ids = [line.id for line in lines]
    active_cameras = 0
    if line_ids:
        cameras = list(
            db.scalars(
                select(Camera).where(
                    Camera.production_line_id.in_(line_ids),
                    Camera.active.is_(True),
                )
            ).all()
        )
        active_cameras = len(cameras)

    line_counts: Counter[uuid.UUID] = Counter(
        item.production_line_id for item in inspections if item.production_line_id is not None
    )
    line_items = [
        LineSummaryItemOut(
            production_line_id=line.id,
            line_name=line.name,
            active=line.active,
            inspection_count=int(line_counts.get(line.id, 0)),
        )
        for line in lines
    ]

    return DashboardOverviewOut(
        kpis=DashboardKpisOut(
            total_inspections=total,
            pass_count=pass_count,
            fail_count=fail_count,
            manual_review_count=manual_count,
            pass_rate=pass_rate,
            fail_rate=fail_rate,
            defect_rate=defect_rate,
            average_quality_score=avg_score,
        ),
        recent_inspections=recent_items,
        defect_distribution=defect_distribution,
        batch_trend=batch_trend,
        line_camera_summary=LineCameraSummaryOut(
            active_lines=sum(1 for line in lines if line.active),
            active_cameras=active_cameras,
            lines=line_items,
        ),
    )


def get_defect_analytics(
    db: Session,
    *,
    ctx: CurrentContext,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    product_id: uuid.UUID | None = None,
    batch_id: uuid.UUID | None = None,
    production_line_id: uuid.UUID | None = None,
    granularity: Literal["day", "week"] = "day",
) -> DefectAnalyticsOut:
    """Compute factory-scoped filtered defect analytics matching OQ-06."""
    stmt = (
        select(Inspection)
        .options(
            selectinload(Inspection.defects),
            selectinload(Inspection.batch),
            selectinload(Inspection.production_line),
        )
        .where(Inspection.factory_id == ctx.factory_id)
    )
    if date_from is not None:
        stmt = stmt.where(Inspection.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Inspection.created_at <= date_to)
    if product_id is not None:
        stmt = stmt.where(Inspection.product_id == product_id)
    if batch_id is not None:
        stmt = stmt.where(Inspection.batch_id == batch_id)
    if production_line_id is not None:
        stmt = stmt.where(Inspection.production_line_id == production_line_id)
    stmt = stmt.order_by(Inspection.created_at.asc())

    inspections = list(db.scalars(stmt).all())
    total_inspections = len(inspections)
    defective_inspections = sum(1 for i in inspections if len(i.defects) > 0)
    total_defects = sum(len(i.defects) for i in inspections)
    defect_rate = (
        round((defective_inspections / total_inspections) * 100.0, 2)
        if total_inspections > 0
        else 0.0
    )

    period_inspections: dict[str, list[Inspection]] = defaultdict(list)
    category_counts: Counter[str] = Counter()
    severity_counts: Counter[Severity] = Counter()
    batch_buckets: dict[uuid.UUID, list[Inspection]] = defaultdict(list)
    line_buckets: dict[uuid.UUID, list[Inspection]] = defaultdict(list)
    batch_names: dict[uuid.UUID, str] = {}
    line_names: dict[uuid.UUID, str] = {}

    for item in inspections:
        pkey = _period_key(item.created_at, granularity)
        period_inspections[pkey].append(item)
        if item.batch_id is not None:
            batch_buckets[item.batch_id].append(item)
            if item.batch is not None:
                batch_names[item.batch_id] = item.batch.batch_code
        if item.production_line_id is not None:
            line_buckets[item.production_line_id].append(item)
            if item.production_line is not None:
                line_names[item.production_line_id] = item.production_line.name
        for d in item.defects:
            category_counts[d.defect_type] += 1
            severity_counts[d.severity] += 1

    ordered_periods = sorted(period_inspections.keys())
    defect_trend: list[DefectTrendPointOut] = []
    pass_fail_trend: list[PassFailTrendPointOut] = []
    for pkey in ordered_periods:
        items = period_inspections[pkey]
        p_total = len(items)
        p_defect_cnt = sum(len(x.defects) for x in items)
        p_with_defects = sum(1 for x in items if len(x.defects) > 0)
        defect_trend.append(
            DefectTrendPointOut(
                period=pkey,
                total_inspections=p_total,
                defect_count=p_defect_cnt,
                defect_rate=round((p_with_defects / p_total) * 100.0, 2) if p_total > 0 else 0.0,
            )
        )
        pass_fail_trend.append(
            PassFailTrendPointOut(
                period=pkey,
                pass_count=sum(1 for x in items if x.decision == Decision.PASS),
                fail_count=sum(1 for x in items if x.decision == Decision.FAIL),
                manual_review_count=sum(
                    1 for x in items if x.decision == Decision.MANUAL_REVIEW
                ),
            )
        )

    common_categories = [
        DefectDistributionItemOut(
            defect_type=dtype,
            count=cnt,
            percentage=round((cnt / total_defects) * 100.0, 2) if total_defects > 0 else 0.0,
        )
        for dtype, cnt in category_counts.most_common()
    ]

    batch_comparisons: list[BatchComparisonItemOut] = []
    for b_id, items in batch_buckets.items():
        b_total = len(items)
        b_defects = sum(len(x.defects) for x in items)
        b_pass = sum(1 for x in items if x.decision == Decision.PASS)
        b_scores = [float(x.quality_score) for x in items if x.quality_score is not None]
        batch_comparisons.append(
            BatchComparisonItemOut(
                batch_id=b_id,
                batch_code=batch_names.get(b_id, str(b_id)),
                total_inspections=b_total,
                defect_count=b_defects,
                pass_rate=round((b_pass / b_total) * 100.0, 2) if b_total > 0 else 0.0,
                average_quality_score=round(sum(b_scores) / len(b_scores), 2) if b_scores else None,
            )
        )

    line_comparisons: list[LineComparisonItemOut] = []
    for l_id, items in line_buckets.items():
        l_total = len(items)
        l_defects = sum(len(x.defects) for x in items)
        l_pass = sum(1 for x in items if x.decision == Decision.PASS)
        line_comparisons.append(
            LineComparisonItemOut(
                production_line_id=l_id,
                line_name=line_names.get(l_id, str(l_id)),
                total_inspections=l_total,
                defect_count=l_defects,
                pass_rate=round((l_pass / l_total) * 100.0, 2) if l_total > 0 else 0.0,
            )
        )

    return DefectAnalyticsOut(
        summary=AnalyticsSummaryOut(
            total_inspections=total_inspections,
            total_defects=total_defects,
            defect_rate=defect_rate,
        ),
        defect_trend=defect_trend,
        pass_fail_trend=pass_fail_trend,
        common_categories=common_categories,
        severity_distribution=SeverityDistributionOut(
            low=int(severity_counts.get(Severity.LOW, 0)),
            medium=int(severity_counts.get(Severity.MEDIUM, 0)),
            high=int(severity_counts.get(Severity.HIGH, 0)),
            critical=int(severity_counts.get(Severity.CRITICAL, 0)),
        ),
        batch_comparisons=batch_comparisons,
        line_comparisons=line_comparisons,
    )
