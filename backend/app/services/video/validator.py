"""Secure server-side validation for uploaded conveyor-belt videos (MP4, AVI, MOV)."""

from __future__ import annotations

import hashlib
import os
import tempfile
from dataclasses import dataclass

import cv2

from app.core.exceptions import AppError
from app.services.inspections.upload_validator import (
    AsyncReadableUpload,
    _validate_and_sanitize_filename,
)

_UPLOAD_READ_CHUNK_BYTES = 1024 * 1024
DEFAULT_MAX_VIDEO_SIZE_BYTES = 250 * 1024 * 1024  # 250 MB

_ALLOWED_VIDEO_EXTS: dict[str, tuple[str, frozenset[str]]] = {
    ".mp4": ("video/mp4", frozenset({"video/mp4", "application/octet-stream", ""})),
    ".avi": ("video/x-msvideo", frozenset({"video/x-msvideo", "video/avi", "video/msvideo", "application/octet-stream", ""})),
    ".mov": ("video/quicktime", frozenset({"video/quicktime", "application/octet-stream", ""})),
}


@dataclass(frozen=True, slots=True)
class ValidatedVideoUpload:
    """Verified video bytes and extracted OpenCV container metadata."""

    content: bytes
    content_type: str
    extension: str
    size_bytes: int
    sha256: str
    sanitized_filename: str
    width: int
    height: int
    fps: float
    total_frames: int
    duration_seconds: float


async def validate_video_upload(
    upload: AsyncReadableUpload,
    *,
    max_size_bytes: int = DEFAULT_MAX_VIDEO_SIZE_BYTES,
) -> ValidatedVideoUpload:
    """Validate uploaded MP4/AVI/MOV video size, extension, MIME, and OpenCV decodability."""
    sanitized_name, ext = _validate_and_sanitize_filename(upload.filename)
    if ext not in _ALLOWED_VIDEO_EXTS:
        raise AppError(
            status_code=400,
            code="INVALID_FILE_TYPE",
            message=f"Unsupported video extension '{ext or 'none'}'. Allowed: .mp4, .avi, .mov.",
        )

    canonical_mime, allowed_mimes = _ALLOWED_VIDEO_EXTS[ext]
    declared_mime = (upload.content_type or "").split(";")[0].strip().lower()
    if declared_mime and declared_mime not in allowed_mimes:
        raise AppError(
            status_code=400,
            code="INVALID_FILE_TYPE",
            message=f"Unsupported video MIME type '{declared_mime}' for '{ext}'.",
        )

    chunks: list[bytes] = []
    total_bytes = 0
    while True:
        chunk = await upload.read(_UPLOAD_READ_CHUNK_BYTES)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > max_size_bytes:
            raise AppError(
                status_code=413,
                code="PAYLOAD_TOO_LARGE",
                message=f"Uploaded video exceeds maximum allowed size of {max_size_bytes // (1024 * 1024)} MB.",
            )
        chunks.append(chunk)

    if total_bytes == 0:
        raise AppError(
            status_code=400,
            code="EMPTY_FILE",
            message="Uploaded video file is empty.",
        )

    content = b"".join(chunks)
    sha256_hex = hashlib.sha256(content).hexdigest()

    fd, tmp_path = tempfile.mkstemp(prefix="vidval-", suffix=ext)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(content)

        cap = cv2.VideoCapture(tmp_path)
        try:
            if not cap.isOpened():
                raise AppError(
                    status_code=400,
                    code="CORRUPTED_VIDEO",
                    message="Uploaded video could not be opened or decoded.",
                )
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
            reported_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)

            ok, first_frame = cap.read()
            if not ok or first_frame is None or first_frame.size == 0:
                raise AppError(
                    status_code=400,
                    code="CORRUPTED_VIDEO",
                    message="Uploaded video contains no readable frames.",
                )
            if width <= 0 or height <= 0:
                height, width = first_frame.shape[:2]
            if fps <= 0.0 or fps > 240.0:
                fps = 25.0

            total_frames = reported_frames if reported_frames > 0 else 1
            duration_sec = round(total_frames / fps, 3) if fps > 0 else 0.0
        finally:
            cap.release()
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass

    return ValidatedVideoUpload(
        content=content,
        content_type=canonical_mime,
        extension=ext,
        size_bytes=total_bytes,
        sha256=sha256_hex,
        sanitized_filename=sanitized_name,
        width=width,
        height=height,
        fps=round(fps, 3),
        total_frames=total_frames,
        duration_seconds=duration_sec,
    )
