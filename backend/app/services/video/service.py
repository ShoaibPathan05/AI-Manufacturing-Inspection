"""Business logic for conveyor-belt video upload, processing orchestration, and result retrieval."""

from __future__ import annotations

import uuid

from fastapi import BackgroundTasks, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import CurrentContext, ensure_demo_scope_rows
from app.models.enums import VideoJobStatus
from app.models.report import Report
from app.models.video_inspection import TrackedProduct, VideoInspection
from app.repositories import batch_repo, product_repo
from app.schemas.video import (
    TrackedProductOut,
    VideoInspectionDetailOut,
    VideoInspectionSummaryOut,
    VideoReportOut,
    VideoStartOut,
    VideoUploadOut,
)
from app.services.storage import (
    BUCKET_INSPECTION_VIDEOS,
    StorageBackend,
    build_scoped_object_key,
)
from app.services.video.validator import validate_video_upload
from app.workers.video_worker import process_video_inspection_job


async def _sign_optional(storage: StorageBackend, key: str | None) -> str | None:
    if not key:
        return None
    return await run_in_threadpool(storage.get_signed_url, key)


async def upload_video(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    background_tasks: BackgroundTasks,
    video_file: UploadFile,
    product_family: str,
    product_profile: str | None = None,
    camera_view: str | None = None,
    product_id: uuid.UUID | None = None,
    batch_id: uuid.UUID | None = None,
    sample_fps: float = 3.0,
    auto_start: bool = False,
) -> VideoUploadOut:
    """Validate uploaded MP4/AVI/MOV video, store locally, and optionally queue processing."""
    ensure_demo_scope_rows(db, ctx)

    clamped_sample_fps = max(0.5, min(15.0, float(sample_fps)))

    if product_id is not None:
        prod = product_repo.get_product(db, factory_id=ctx.factory_id, product_id=product_id)
        if prod is None:
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Product not found in this factory.",
            )
    if batch_id is not None:
        batch = batch_repo.get_batch(db, factory_id=ctx.factory_id, batch_id=batch_id)
        if batch is None:
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Batch not found in this factory.",
            )

    validated = await validate_video_upload(video_file)
    video_id = uuid.uuid4()
    storage_key = build_scoped_object_key(
        BUCKET_INSPECTION_VIDEOS,
        f"{video_id}/{uuid.uuid4()}{validated.extension}",
    )
    stored = await run_in_threadpool(
        storage.put_bytes, storage_key, validated.content, validated.content_type
    )

    initial_status = VideoJobStatus.QUEUED if auto_start else VideoJobStatus.UPLOADED
    initial_summary: dict[str, object] = {
        "sample_fps": clamped_sample_fps,
        "current_stage": "QUEUED" if auto_start else "VALIDATED",
    }
    if product_profile and product_profile.strip():
        initial_summary["product_profile"] = product_profile.strip().lower()
    if camera_view and camera_view.strip():
        initial_summary["camera_view"] = camera_view.strip().lower()

    row = VideoInspection(
        id=video_id,
        factory_id=ctx.factory_id,
        product_id=product_id,
        batch_id=batch_id,
        uploaded_by=ctx.user_id,
        product_family=product_family.strip().lower(),
        original_filename=validated.sanitized_filename,
        content_type=validated.content_type,
        file_size_bytes=validated.size_bytes,
        storage_provider=stored.provider,
        storage_bucket=stored.bucket,
        storage_key=stored.storage_key,
        duration_seconds=validated.duration_seconds,
        fps=validated.fps,
        width=validated.width,
        height=validated.height,
        total_frames=validated.total_frames,
        status=initial_status,
        progress_percent=0.0,
        summary_json=initial_summary,
    )
    try:
        db.add(row)
        db.commit()
        db.refresh(row)
    except Exception:
        db.rollback()
        try:
            await run_in_threadpool(storage.delete, stored.storage_key)
        except Exception:
            pass
        raise

    if auto_start:
        background_tasks.add_task(process_video_inspection_job, row.id, storage=storage)

    prefix = get_settings().API_V1_PREFIX.rstrip("/")
    return VideoUploadOut(
        video_id=row.id,
        status=row.status,
        original_filename=row.original_filename,
        content_type=row.content_type,
        file_size_bytes=row.file_size_bytes,
        width=row.width,
        height=row.height,
        fps=row.fps,
        total_frames=row.total_frames,
        duration_seconds=row.duration_seconds,
        product_family=row.product_family,
        status_url=f"{prefix}/videos/{row.id}",
        start_url=f"{prefix}/videos/{row.id}/start",
        created_at=row.created_at,
    )


def start_video_processing(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    background_tasks: BackgroundTasks,
    video_id: uuid.UUID,
) -> VideoStartOut:
    """Queue an uploaded or failed video inspection job for background processing."""
    row = db.scalar(
        select(VideoInspection).where(
            VideoInspection.id == video_id,
            VideoInspection.factory_id == ctx.factory_id,
        )
    )
    if row is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Video inspection job not found.",
        )

    if row.status not in (VideoJobStatus.PROCESSING, VideoJobStatus.COMPLETED):
        row.status = VideoJobStatus.QUEUED
        row.progress_percent = 0.0
        row.error_message = None
        db.commit()
        db.refresh(row)
        background_tasks.add_task(process_video_inspection_job, row.id, storage=storage)

    prefix = get_settings().API_V1_PREFIX.rstrip("/")
    return VideoStartOut(
        video_id=row.id,
        status=row.status,
        progress_percent=row.progress_percent,
        status_url=f"{prefix}/videos/{row.id}",
    )


async def _to_summary_out(
    db: Session, row: VideoInspection, storage: StorageBackend
) -> VideoInspectionSummaryOut:
    report_url: str | None = None
    if row.report_id is not None:
        rep = db.scalar(select(Report).where(Report.id == row.report_id))
        if rep is not None and rep.storage_key:
            report_url = await _sign_optional(storage, rep.storage_key)

    return VideoInspectionSummaryOut(
        video_id=row.id,
        status=row.status,
        progress_percent=row.progress_percent,
        original_filename=row.original_filename,
        product_family=row.product_family,
        product_id=row.product_id,
        batch_id=row.batch_id,
        duration_seconds=row.duration_seconds,
        fps=row.fps,
        width=row.width,
        height=row.height,
        total_frames=row.total_frames,
        sampled_frames=row.sampled_frames,
        frames_inspected=row.frames_inspected,
        total_products_detected=row.total_products_detected,
        passed_count=row.passed_count,
        failed_count=row.failed_count,
        manual_review_count=row.manual_review_count,
        tracking_failures_count=row.tracking_failures_count,
        report_id=row.report_id,
        report_download_url=report_url,
        error_message=row.error_message,
        created_at=row.created_at,
        started_at=row.started_at,
        completed_at=row.completed_at,
    )


async def _to_product_out(tp: TrackedProduct, storage: StorageBackend) -> TrackedProductOut:
    return TrackedProductOut(
        id=tp.id,
        tracking_label=tp.tracking_label,
        inspection_id=tp.inspection_id,
        first_timestamp_sec=tp.first_timestamp_sec,
        last_timestamp_sec=tp.last_timestamp_sec,
        best_frame_index=tp.best_frame_index,
        best_timestamp_sec=tp.best_timestamp_sec,
        best_frame_sharpness=tp.best_frame_sharpness,
        bbox=tp.bbox,
        product_family=tp.product_family,
        detection_confidence=tp.detection_confidence,
        tracking_status=tp.tracking_status,
        quality_score=tp.quality_score,
        anomaly_score=tp.anomaly_score,
        decision=tp.decision,
        severity=tp.severity,
        explanation=tp.explanation,
        scoring_breakdown=dict(tp.scoring_breakdown or {}),
        model_info=dict(tp.model_info or {}),
        crop_image_url=await _sign_optional(storage, tp.crop_storage_key),
        annotated_image_url=await _sign_optional(storage, tp.annotated_storage_key),
        heatmap_image_url=await _sign_optional(storage, tp.heatmap_storage_key),
        created_at=tp.created_at,
    )


async def list_videos(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    offset: int,
    limit: int,
) -> tuple[list[VideoInspectionSummaryOut], int]:
    total = (
        db.scalar(
            select(func.count(VideoInspection.id)).where(
                VideoInspection.factory_id == ctx.factory_id
            )
        )
        or 0
    )
    rows = db.scalars(
        select(VideoInspection)
        .where(VideoInspection.factory_id == ctx.factory_id)
        .order_by(VideoInspection.created_at.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    items = [await _to_summary_out(db, r, storage) for r in rows]
    return items, int(total)


async def get_video_detail(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    video_id: uuid.UUID,
) -> VideoInspectionDetailOut:
    row = db.scalar(
        select(VideoInspection)
        .options(selectinload(VideoInspection.tracked_products))
        .where(
            VideoInspection.id == video_id,
            VideoInspection.factory_id == ctx.factory_id,
        )
    )
    if row is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Video inspection job not found.",
        )

    summary_dto = await _to_summary_out(db, row, storage)
    products = [await _to_product_out(tp, storage) for tp in row.tracked_products]
    return VideoInspectionDetailOut(
        **summary_dto.model_dump(),
        summary=dict(row.summary_json or {}),
        products=products,
    )


async def list_video_products(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    video_id: uuid.UUID,
) -> list[TrackedProductOut]:
    row = db.scalar(
        select(VideoInspection)
        .options(selectinload(VideoInspection.tracked_products))
        .where(
            VideoInspection.id == video_id,
            VideoInspection.factory_id == ctx.factory_id,
        )
    )
    if row is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Video inspection job not found.",
        )
    return [await _to_product_out(tp, storage) for tp in row.tracked_products]


async def get_video_product_detail(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    video_id: uuid.UUID,
    tracking_label: str,
) -> TrackedProductOut:
    tp = db.scalar(
        select(TrackedProduct)
        .join(VideoInspection, TrackedProduct.video_inspection_id == VideoInspection.id)
        .where(
            VideoInspection.id == video_id,
            VideoInspection.factory_id == ctx.factory_id,
            TrackedProduct.tracking_label == tracking_label,
        )
    )
    if tp is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message=f"Tracked product '{tracking_label}' not found for video '{video_id}'.",
        )
    return await _to_product_out(tp, storage)


async def get_video_report(
    db: Session,
    *,
    ctx: CurrentContext,
    storage: StorageBackend,
    video_id: uuid.UUID,
) -> VideoReportOut:
    row = db.scalar(
        select(VideoInspection).where(
            VideoInspection.id == video_id,
            VideoInspection.factory_id == ctx.factory_id,
        )
    )
    if row is None:
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Video inspection job not found.",
        )

    download_url: str | None = None
    rep_status = "pending"
    if row.report_id is not None:
        rep = db.scalar(select(Report).where(Report.id == row.report_id))
        if rep is not None:
            rep_status = rep.status
            if rep.storage_key:
                download_url = await _sign_optional(storage, rep.storage_key)

    return VideoReportOut(
        video_id=row.id,
        report_id=row.report_id,
        status=rep_status,
        download_url=download_url,
        summary=dict(row.summary_json or {}),
    )
