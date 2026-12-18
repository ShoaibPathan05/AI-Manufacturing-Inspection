"""Human-reviewed feedback dataset curation & versioned promotion gating (never auto-retrains)."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field


class ReviewedSampleRecord(BaseModel):
    """Single verified human review entry exported from PostgreSQL feedback_dataset_items."""

    feedback_item_id: str
    inspection_id: str
    product_id: str
    product_family: str | None = None
    review_state: str
    action: str
    original_defect_type: str | None = None
    corrected_defect_type: str | None = None
    corrected_severity: str | None = None
    image_storage_key: str
    model_version: str | None = None
    reason: str | None = None
    reviewed_at: datetime


class FeedbackSnapshotManifest(BaseModel):
    """Immutable curated feedback snapshot queued for offline validation-gated retraining."""

    dataset_version: str
    created_at: datetime
    sample_count: int
    class_counts: dict[str, int] = Field(default_factory=dict)
    false_positive_count: int = 0
    corrected_count: int = 0
    confirmed_count: int = 0
    auto_retrain_triggered: bool = False
    records: list[ReviewedSampleRecord] = Field(default_factory=list)


def curate_feedback_snapshot(
    records: list[ReviewedSampleRecord],
    *,
    dataset_version: str,
    output_path: Path,
) -> FeedbackSnapshotManifest:
    """Package human-reviewed records into a versioned JSON snapshot without mutating live weights."""
    eligible = [
        r for r in records if r.review_state in {"confirmed", "rejected", "corrected"}
    ]
    class_counts: dict[str, int] = {}
    fp_cnt = corr_cnt = conf_cnt = 0
    for rec in eligible:
        if rec.review_state == "rejected":
            fp_cnt += 1
        elif rec.review_state == "corrected":
            corr_cnt += 1
            cls_name = rec.corrected_defect_type or rec.original_defect_type or "unclassified"
            class_counts[cls_name] = class_counts.get(cls_name, 0) + 1
        elif rec.review_state == "confirmed":
            conf_cnt += 1
            cls_name = rec.original_defect_type or "confirmed_defect"
            class_counts[cls_name] = class_counts.get(cls_name, 0) + 1

    snapshot = FeedbackSnapshotManifest(
        dataset_version=dataset_version,
        created_at=datetime.now(timezone.utc),
        sample_count=len(eligible),
        class_counts=class_counts,
        false_positive_count=fp_cnt,
        corrected_count=corr_cnt,
        confirmed_count=conf_cnt,
        auto_retrain_triggered=False,
        records=eligible,
    )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(snapshot.model_dump_json(indent=2), encoding="utf-8")
    return snapshot
