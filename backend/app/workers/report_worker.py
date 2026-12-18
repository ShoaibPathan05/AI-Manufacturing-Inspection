"""Background worker generating ReportLab PDFs and uploading safely to StorageBackend."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.logging import redact_sensitive
from app.db.base import utc_now
from app.db.session import session_scope
from app.models.enums import Decision
from app.models.inspection import Inspection
from app.models.report import Report
from app.services.reports.pdf_builder import (
    build_inspection_report_pdf,
    build_summary_report_pdf,
)
from app.services.storage import StorageBackend, build_scoped_object_key, get_storage_backend

logger = logging.getLogger(__name__)


def _parse_iso_dt(value: object) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    cleaned = value.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    return datetime.fromisoformat(cleaned)


def _safe_report_error(exc: Exception) -> str:
    cls_name = exc.__class__.__name__
    raw = str(exc)
    if "\\" in raw or ":/" in raw or "/" in raw:
        return f"Report generation failed ({cls_name})."
    return redact_sensitive(f"{cls_name}: {raw}")[:240]


def process_report_job(
    report_id: uuid.UUID,
    *,
    storage: StorageBackend | None = None,
) -> None:
    """Build and store a PDF report asynchronously (queued -> processing -> completed | failed)."""
    active_storage = storage or get_storage_backend()

    with session_scope() as db:
        report = db.scalar(select(Report).where(Report.id == report_id))
        if report is None:
            return
        if report.status == "completed" and report.storage_key:
            return
        report.status = "processing"
        report.error_message = None

    written_key: str | None = None
    try:
        with session_scope() as db:
            report = db.scalar(select(Report).where(Report.id == report_id))
            if report is None:
                return

            factory_id = report.factory_id
            if report.report_type == "inspection" and report.inspection_id is not None:
                inspection = db.scalar(
                    select(Inspection)
                    .options(
                        selectinload(Inspection.product),
                        selectinload(Inspection.batch),
                        selectinload(Inspection.defects),
                        selectinload(Inspection.reviews),
                    )
                    .where(Inspection.id == report.inspection_id)
                )
                if inspection is None:
                    raise ValueError("Linked inspection record no longer exists.")

                img_bytes: bytes | None = None
                try:
                    img_bytes = active_storage.get_bytes(inspection.image_storage_key)
                except Exception:
                    img_bytes = None

                pdf_bytes = build_inspection_report_pdf(
                    report=report, inspection=inspection, image_bytes=img_bytes
                )
            else:
                filters = dict(report.filters or {})
                stmt = (
                    select(Inspection)
                    .options(
                        selectinload(Inspection.product),
                        selectinload(Inspection.defects),
                    )
                    .where(Inspection.factory_id == factory_id)
                )
                if filters.get("product_id"):
                    stmt = stmt.where(Inspection.product_id == uuid.UUID(str(filters["product_id"])))
                if filters.get("batch_id"):
                    stmt = stmt.where(Inspection.batch_id == uuid.UUID(str(filters["batch_id"])))
                if filters.get("production_line_id"):
                    stmt = stmt.where(
                        Inspection.production_line_id
                        == uuid.UUID(str(filters["production_line_id"]))
                    )
                if filters.get("decision"):
                    stmt = stmt.where(Inspection.decision == Decision(str(filters["decision"])))
                date_from = _parse_iso_dt(filters.get("date_from"))
                date_to = _parse_iso_dt(filters.get("date_to"))
                if date_from is not None:
                    stmt = stmt.where(Inspection.created_at >= date_from)
                if date_to is not None:
                    stmt = stmt.where(Inspection.created_at <= date_to)
                stmt = stmt.order_by(Inspection.created_at.desc())

                inspections = list(db.scalars(stmt).all())
                pdf_bytes = build_summary_report_pdf(report=report, inspections=inspections)

            settings = get_settings()
            report_bucket = settings.SUPABASE_BUCKET_INSPECTION_REPORTS
            if report.report_type == "inspection" and report.inspection_id is not None:
                preferred_key = build_scoped_object_key(
                    report_bucket, f"{report.inspection_id}/report.pdf"
                )
                if active_storage.exists(preferred_key):
                    storage_key = build_scoped_object_key(
                        report_bucket, f"{report.inspection_id}/report_{report.id}.pdf"
                    )
                else:
                    storage_key = preferred_key
            else:
                storage_key = build_scoped_object_key(
                    report_bucket, f"summary/{factory_id or 'default'}/{report.id}/report.pdf"
                )

            stored = active_storage.put_bytes(storage_key, pdf_bytes, "application/pdf")
            written_key = stored.storage_key

            completed_ts = utc_now()
            report.storage_key = stored.storage_key
            report.storage_provider = stored.provider
            report.storage_bucket = stored.bucket
            report.report_metadata = {
                "provider": stored.provider,
                "bucket": stored.bucket,
                "object_key": stored.object_key,
                "file_type": "inspection_report",
                "content_type": "application/pdf",
                "size_bytes": stored.size_bytes,
                "sha256": stored.sha256,
                "inspection_id": str(report.inspection_id) if report.inspection_id else None,
                "created_at": completed_ts.isoformat(),
            }
            report.status = "completed"
            report.completed_at = completed_ts
            report.error_message = None

    except Exception as exc:
        logger.error("Report generation %s failed: %s", report_id, exc.__class__.__name__)
        if written_key is not None:
            try:
                active_storage.delete(written_key)
            except Exception:
                pass
        with session_scope() as fail_db:
            failed = fail_db.scalar(select(Report).where(Report.id == report_id))
            if failed is not None and failed.status != "completed":
                failed.status = "failed"
                failed.error_message = _safe_report_error(exc)
                failed.completed_at = utc_now()
