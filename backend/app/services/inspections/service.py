"""Business logic for Inspection submission, signed URL enrichment, and history queries."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime

from fastapi import BackgroundTasks, UploadFile
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import CurrentContext, ensure_demo_scope_rows
from app.models.enums import InspectionSource, InspectionStatus, ReviewState
from app.models.inspection import Inspection, ModelRun
from app.repositories import batch_repo, inspection_repo, product_repo
from app.schemas.common import PaginationMeta
from app.schemas.inspection import (
    DefectOut,
    InspectionAcceptedData,
    InspectionDetailOut,
    InspectionListItemOut,
    ModelSummaryModelsOut,
    ModelSummaryOut,
    SingleModelSummaryOut,
)
from app.services.inspections.upload_validator import read_and_validate_upload_file
from app.services.storage import StorageBackend, build_scoped_object_key
from app.workers.inspection_worker import process_inspection_job

logger = logging.getLogger(__name__)


def _derive_model_summary_from_runs(inspection: Inspection) -> ModelSummaryOut:
    """Reconstruct OQ-08 model_summary cleanly from persisted ModelRun rows."""
    runs: list[ModelRun] = sorted(inspection.model_runs or [], key=lambda r: r.created_at)
    known_run: ModelRun | None = None
    anomaly_run: ModelRun | None = None

    for run in runs:
        role = (run.parameters or {}).get("model_role")
        if role == "known_defect" or run.model_name.lower().startswith("yolo"):
            known_run = run
        elif role == "unknown_anomaly" or run.model_name.lower().startswith("patchcore"):
            anomaly_run = run

    def _to_single(run: ModelRun | None, default_name: str) -> SingleModelSummaryOut:
        if run is None:
            return SingleModelSummaryOut(
                model_name=default_name,
                model_version=None,
                inference_status="unavailable",
                duration_ms=None,
                warnings=[],
            )
        return SingleModelSummaryOut(
            model_name=run.model_name,
            model_version=None if run.model_version == "unavailable" else run.model_version,
            inference_status=run.inference_status,
            duration_ms=run.duration_ms,
            warnings=list(run.warnings or []),
        )

    known_out = _to_single(known_run, "YOLOv8")
    anomaly_out = _to_single(anomaly_run, "PatchCore")

    statuses = {known_out.inference_status, anomaly_out.inference_status}
    if not runs:
        overall_status = "failed" if inspection.status == InspectionStatus.FAILED else "unavailable"
    elif statuses == {"success"}:
        overall_status = "success"
    elif "success" in statuses:
        overall_status = "partial"
    elif "failed" in statuses:
        overall_status = "failed"
    else:
        overall_status = "unavailable"

    combined_warnings: list[str] = []
    if not runs and inspection.status in {InspectionStatus.QUEUED, InspectionStatus.PROCESSING}:
        combined_warnings.append("Inspection inference has not completed yet.")
    for msg in (*known_out.warnings, *anomaly_out.warnings):
        if msg and msg not in combined_warnings:
            combined_warnings.append(msg)

    known_ver = known_out.model_version or "unavailable"
    anom_ver = anomaly_out.model_version or "unavailable"
    return ModelSummaryOut(
        model_name="YOLO + PatchCore",
        model_version=f"yolo:{known_ver} | patchcore:{anom_ver}",
        inference_status=overall_status,
        warnings=combined_warnings,
        models=ModelSummaryModelsOut(
            known_defect=known_out,
            unknown_anomaly=anomaly_out,
        ),
    )


async def submit_inspection(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    background_tasks: BackgroundTasks,
    product_id: uuid.UUID,
    image: UploadFile | None,
    batch_id: uuid.UUID | None = None,
    serial_number: str | None = None,
    barcode_value: str | None = None,
    production_line_id: uuid.UUID | None = None,
    camera_id: uuid.UUID | None = None,
    captured_at: datetime | None = None,
    source: InspectionSource = InspectionSource.UPLOAD,
    operator_note: str | None = None,
) -> InspectionAcceptedData:
    """Validate inspection payload/image, store original bytes cleanly, and queue worker."""
    if source == InspectionSource.IP_CAMERA:
        raise AppError(
            status_code=400,
            code="UNSUPPORTED_CAMERA_SOURCE",
            message=(
                "Live IP camera stream ingestion is not configured or connected in this environment; "
                "use source='upload' or 'webcam' with an image file."
            ),
        )

    if image is None:
        raise AppError(
            status_code=422,
            code="VALIDATION_ERROR",
            message="An image file is required in multipart field 'image'.",
        )

    product = product_repo.get_product(db, factory_id=ctx.factory_id, product_id=product_id)
    if product is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Referenced product_id was not found in this factory.",
        )

    if batch_id is not None:
        batch = batch_repo.get_batch(db, factory_id=ctx.factory_id, batch_id=batch_id)
        if batch is None:
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Referenced batch_id was not found in this factory.",
            )
        if batch.product_id != product.id:
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="batch_id does not belong to the specified product_id.",
            )

    if production_line_id is not None:
        line = batch_repo.get_production_line(
            db, factory_id=ctx.factory_id, production_line_id=production_line_id
        )
        if line is None:
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Referenced production_line_id was not found in this factory.",
            )

    if camera_id is not None:
        camera = inspection_repo.get_camera_in_factory(
            db, factory_id=ctx.factory_id, camera_id=camera_id
        )
        if camera is None:
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Referenced camera_id was not found in this factory.",
            )

    settings = get_settings()
    validated = await read_and_validate_upload_file(
        image,
        max_size_bytes=settings.max_upload_size_bytes,
        allowed_mime_types=settings.allowed_image_mime_types_list,
    )

    ensure_demo_scope_rows(db, ctx, settings=settings)

    inspection_id = uuid.uuid4()
    batch_seg = str(batch_id) if batch_id is not None else "unassigned"
    rel_object_key = (
        f"{ctx.factory_id}/{product.id}/{batch_seg}/{inspection_id}/original{validated.extension}"
    )
    storage_key = build_scoped_object_key(
        settings.SUPABASE_BUCKET_INSPECTION_IMAGES, rel_object_key
    )
    stored = await run_in_threadpool(
        storage.put_bytes,
        storage_key,
        validated.content,
        validated.content_type,
    )

    insp_ts = captured_at if captured_at is not None else datetime.now(tz=product.created_at.tzinfo)
    try:
        inspection = Inspection(
            id=inspection_id,
            factory_id=ctx.factory_id,
            product_id=product.id,
            batch_id=batch_id,
            serial_number=serial_number.strip() if serial_number and serial_number.strip() else None,
            barcode_value=barcode_value.strip() if barcode_value and barcode_value.strip() else None,
            production_line_id=production_line_id,
            camera_id=camera_id,
            image_storage_key=stored.storage_key,
            storage_provider=stored.provider,
            storage_bucket=stored.bucket,
            image_metadata={
                "provider": stored.provider,
                "bucket": stored.bucket,
                "object_key": stored.object_key,
                "file_type": "inspection_image",
                "content_type": stored.content_type,
                "size_bytes": stored.size_bytes,
                "sha256": stored.sha256,
                "width": validated.width,
                "height": validated.height,
                "product_id": str(product.id),
                "batch_id": str(batch_id) if batch_id is not None else None,
                "inspection_id": str(inspection_id),
                "created_at": insp_ts.isoformat(),
            },
            source=source,
            status=InspectionStatus.QUEUED,
            review_state=ReviewState.PENDING,
            operator_note=operator_note.strip() if operator_note and operator_note.strip() else None,
            created_at=insp_ts,
        )
        db.add(inspection)
        db.commit()
        db.refresh(inspection)
    except Exception:
        db.rollback()
        try:
            await run_in_threadpool(storage.delete, stored.storage_key)
        except Exception as cleanup_exc:
            logger.warning(
                "Orphan upload cleanup failed for '%s': %s",
                stored.storage_key,
                cleanup_exc.__class__.__name__,
            )
        raise

    background_tasks.add_task(process_inspection_job, inspection.id, storage=storage)
    return InspectionAcceptedData(
        inspection_id=inspection.id,
        status=inspection.status,
        status_url=f"{settings.API_V1_PREFIX}/inspections/{inspection.id}",
    )


async def list_inspections(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    page: int,
    page_size: int,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    product_id: uuid.UUID | None = None,
    batch_id: uuid.UUID | None = None,
    production_line_id: uuid.UUID | None = None,
    decision=None,
    status=None,
    defect_type: str | None = None,
    review_state=None,
    serial_number: str | None = None,
    search: str | None = None,
) -> tuple[list[InspectionListItemOut], PaginationMeta]:
    """List paginated inspections with signed URLs."""
    rows, meta = inspection_repo.list_inspections(
        db,
        factory_id=ctx.factory_id,
        page=page,
        page_size=page_size,
        date_from=date_from,
        date_to=date_to,
        product_id=product_id,
        batch_id=batch_id,
        production_line_id=production_line_id,
        decision=decision,
        status=status,
        defect_type=defect_type,
        review_state=review_state,
        serial_number=serial_number,
        search=search,
    )
    items: list[InspectionListItemOut] = []
    for row in rows:
        signed_image = await run_in_threadpool(storage.get_signed_url, row.image_storage_key)
        items.append(
            InspectionListItemOut(
                inspection_id=row.id,
                product_id=row.product_id,
                product_code=row.product.product_code if row.product else None,
                product_name=row.product.name if row.product else None,
                batch_id=row.batch_id,
                serial_number=row.serial_number,
                barcode_value=row.barcode_value,
                production_line_id=row.production_line_id,
                camera_id=row.camera_id,
                source=row.source,
                status=row.status,
                decision=row.decision,
                quality_score=row.quality_score,
                quality_rule_version=row.quality_rule_version,
                review_state=row.review_state,
                defect_count=len(row.defects),
                image_url=signed_image,
                created_at=row.created_at,
                completed_at=row.completed_at,
            )
        )
    return items, meta


async def get_inspection_detail(
    db: Session,
    *,
    ctx: CurrentContext,
    inspection_id: uuid.UUID,
    storage: StorageBackend,
) -> InspectionDetailOut:
    """Return full inspection details including signed URLs, defects, and model_summary."""
    row = inspection_repo.get_inspection(
        db, factory_id=ctx.factory_id, inspection_id=inspection_id, with_details=True
    )
    if row is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Inspection record not found.",
        )

    signed_image = await run_in_threadpool(storage.get_signed_url, row.image_storage_key)
    defect_items: list[DefectOut] = []
    for defect in sorted(row.defects, key=lambda d: str(d.id)):
        ev_url = (
            await run_in_threadpool(storage.get_signed_url, defect.evidence_storage_key)
            if defect.evidence_storage_key
            else None
        )
        hm_url = (
            await run_in_threadpool(storage.get_signed_url, defect.heatmap_storage_key)
            if defect.heatmap_storage_key
            else None
        )
        defect_items.append(
            DefectOut(
                defect_id=defect.id,
                defect_type=defect.defect_type,
                source=defect.source,
                severity=defect.severity,
                confidence=defect.confidence,
                anomaly_score=defect.anomaly_score,
                bbox=defect.bbox,
                affected_area_px=defect.affected_area_px,
                affected_area_ratio=defect.affected_area_ratio,
                affected_area_mm2=defect.affected_area_mm2,
                evidence_image_url=ev_url,
                heatmap_url=hm_url,
            )
        )

    return InspectionDetailOut(
        inspection_id=row.id,
        factory_id=row.factory_id,
        product_id=row.product_id,
        product_code=row.product.product_code if row.product else None,
        product_name=row.product.name if row.product else None,
        batch_id=row.batch_id,
        serial_number=row.serial_number,
        barcode_value=row.barcode_value,
        production_line_id=row.production_line_id,
        camera_id=row.camera_id,
        source=row.source,
        status=row.status,
        decision=row.decision,
        quality_score=row.quality_score,
        quality_rule_version=row.quality_rule_version,
        score_breakdown=row.score_breakdown,
        defects=defect_items if row.status == InspectionStatus.COMPLETED else [],
        model_summary=_derive_model_summary_from_runs(row),
        image_url=signed_image,
        operator_note=row.operator_note,
        error_message=row.error_message,
        created_at=row.created_at,
        completed_at=row.completed_at,
        review_state=row.review_state,
    )
