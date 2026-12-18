"""Canonical domain enums shared across database models and API schemas."""

from __future__ import annotations

from enum import StrEnum


class InspectionStatus(StrEnum):
    """Lifecycle status of an inspection job."""

    QUEUED = "queued"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


class Decision(StrEnum):
    """Deterministic backend quality decision."""

    PASS = "PASS"
    FAIL = "FAIL"
    MANUAL_REVIEW = "MANUAL_REVIEW"


class ReviewState(StrEnum):
    """Human-in-the-loop review state."""

    PENDING = "pending"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"
    CORRECTED = "corrected"


class ReviewAction(StrEnum):
    """Allowed reviewer actions on an inspection."""

    CONFIRM_DEFECT = "confirm_defect"
    FALSE_POSITIVE = "false_positive"
    CORRECT_DEFECT_TYPE = "correct_defect_type"
    CHANGE_SEVERITY = "change_severity"
    ACCEPT_WITH_REASON = "accept_with_reason"


class Severity(StrEnum):
    """Rule-driven defect severity tier."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class DefectSource(StrEnum):
    """Origin of a defect finding."""

    KNOWN_MODEL = "known_model"
    ANOMALY_MODEL = "anomaly_model"
    HUMAN_REVIEW = "human_review"


class ReferenceProfileStatus(StrEnum):
    """Readiness of a product's PatchCore normal-reference profile."""

    NOT_READY = "not_ready"
    BUILDING = "building"
    READY = "ready"
    FAILED = "failed"


class InspectionSource(StrEnum):
    """Acquisition source for an inspection (WEBCAM deprecated in favor of uploaded video)."""

    UPLOAD = "upload"
    WEBCAM = "webcam"
    IP_CAMERA = "ip_camera"


class VideoJobStatus(StrEnum):
    """Lifecycle status of an uploaded conveyor-belt video inspection job."""

    UPLOADED = "UPLOADED"
    QUEUED = "QUEUED"
    PROCESSING = "PROCESSING"
    COMPLETED = "COMPLETED"
    PARTIALLY_COMPLETED = "PARTIALLY_COMPLETED"
    FAILED = "FAILED"
