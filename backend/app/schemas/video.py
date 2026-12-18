"""Pydantic v2 schemas for conveyor-belt video upload, tracking, and inspection results."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from app.models.enums import Decision, Severity, VideoJobStatus


class VideoUploadOut(BaseModel):
    """Response returned after uploading a conveyor-belt video."""

    video_id: uuid.UUID
    status: VideoJobStatus
    original_filename: str
    content_type: str
    file_size_bytes: int
    width: int | None = None
    height: int | None = None
    fps: float | None = None
    total_frames: int | None = None
    duration_seconds: float | None = None
    product_family: str
    status_url: str
    start_url: str
    created_at: datetime


class VideoStartOut(BaseModel):
    """HTTP 202 response returned when video inspection processing is queued."""

    video_id: uuid.UUID
    status: VideoJobStatus
    progress_percent: float
    status_url: str


class TrackedProductOut(BaseModel):
    """Individual tracked product inspection result with explainable scoring and evidence URLs."""

    id: uuid.UUID
    tracking_label: str
    inspection_id: uuid.UUID | None = None
    first_timestamp_sec: float
    last_timestamp_sec: float
    best_frame_index: int
    best_timestamp_sec: float
    best_frame_sharpness: float | None = None
    bbox: dict[str, float] | None = None
    product_family: str
    detection_confidence: float | None = None
    tracking_status: str
    quality_score: float | None = None
    anomaly_score: float | None = None
    decision: Decision
    severity: Severity | None = None
    explanation: str
    scoring_breakdown: dict[str, Any] = Field(default_factory=dict)
    model_info: dict[str, Any] = Field(default_factory=dict)
    crop_image_url: str | None = None
    annotated_image_url: str | None = None
    heatmap_image_url: str | None = None
    created_at: datetime


class VideoInspectionSummaryOut(BaseModel):
    """Paginated/list summary of a video inspection job."""

    video_id: uuid.UUID
    status: VideoJobStatus
    progress_percent: float
    original_filename: str
    product_family: str
    product_id: uuid.UUID | None = None
    batch_id: uuid.UUID | None = None
    duration_seconds: float | None = None
    fps: float | None = None
    width: int | None = None
    height: int | None = None
    total_frames: int | None = None
    sampled_frames: int
    frames_inspected: int
    total_products_detected: int
    passed_count: int
    failed_count: int
    manual_review_count: int
    tracking_failures_count: int
    report_id: uuid.UUID | None = None
    report_download_url: str | None = None
    error_message: str | None = None
    created_at: datetime
    started_at: datetime | None = None
    completed_at: datetime | None = None


class VideoInspectionDetailOut(VideoInspectionSummaryOut):
    """Detailed video inspection view including summary statistics and tracked products."""

    summary: dict[str, Any] = Field(default_factory=dict)
    products: list[TrackedProductOut] = Field(default_factory=list)


class VideoReportOut(BaseModel):
    """Video-level PDF report metadata and signed download URL."""

    video_id: uuid.UUID
    report_id: uuid.UUID | None = None
    status: str
    download_url: str | None = None
    summary: dict[str, Any] = Field(default_factory=dict)
