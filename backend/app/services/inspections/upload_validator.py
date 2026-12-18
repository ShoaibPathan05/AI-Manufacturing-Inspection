"""Secure server-side validation for uploaded inspection and reference images."""

from __future__ import annotations

import hashlib
import io
import re
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from PIL import Image, UnidentifiedImageError

from app.core.exceptions import AppError

# Guard against decompression-bomb payloads while allowing high-resolution industrial photos.
MAX_IMAGE_PIXELS = 40_000_000
_UPLOAD_READ_CHUNK_BYTES = 1024 * 1024

_FORMAT_SPECS: dict[str, tuple[str, str, frozenset[str]]] = {
    # Pillow format -> (canonical MIME, canonical extension, allowed extensions)
    "JPEG": ("image/jpeg", ".jpg", frozenset({".jpg", ".jpeg"})),
    "PNG": ("image/png", ".png", frozenset({".png"})),
    "WEBP": ("image/webp", ".webp", frozenset({".webp"})),
}

_MIME_TO_FORMAT: dict[str, str] = {
    "image/jpeg": "JPEG",
    "image/jpg": "JPEG",
    "image/png": "PNG",
    "image/webp": "WEBP",
}

_CONTROL_CHAR_RE = re.compile(r"[\x00-\x1f\x7f]")
_SAFE_DISPLAY_NAME_RE = re.compile(r"[^A-Za-z0-9._ -]+")


class AsyncReadableUpload(Protocol):
    """Minimal protocol matching FastAPI/Starlette UploadFile without tight coupling."""

    filename: str | None
    content_type: str | None

    async def read(self, size: int = -1) -> bytes: ...


@dataclass(frozen=True, slots=True)
class ValidatedImageUpload:
    """Verified image bytes and safe extracted metadata (original bytes preserved)."""

    content: bytes
    content_type: str
    image_format: str
    extension: str
    width: int
    height: int
    size_bytes: int
    sha256: str
    sanitized_filename: str


def _validate_and_sanitize_filename(filename: str | None) -> tuple[str, str]:
    """Reject traversal/null-byte filenames and return (sanitized_display_name, lowercase_ext)."""
    if filename is None or not filename.strip():
        return "upload", ""

    if "\x00" in filename or _CONTROL_CHAR_RE.search(filename):
        raise AppError(
            status_code=400,
            code="INVALID_FILE_TYPE",
            message="Uploaded filename contains disallowed control characters.",
        )

    if "/" in filename or "\\" in filename or ".." in filename:
        raise AppError(
            status_code=400,
            code="INVALID_FILE_TYPE",
            message="Uploaded filename must not contain path separators or traversal sequences.",
        )

    base = filename.strip()
    ext = Path(base).suffix.lower()
    cleaned = _SAFE_DISPLAY_NAME_RE.sub("_", base).strip(" .") or "upload"
    return cleaned[:120], ext


def _resolve_allowed_formats(allowed_mime_types: Sequence[str] | None) -> set[str]:
    if not allowed_mime_types:
        return set(_FORMAT_SPECS.keys())
    formats: set[str] = set()
    for raw_mime in allowed_mime_types:
        fmt = _MIME_TO_FORMAT.get(raw_mime.strip().lower())
        if fmt is not None:
            formats.add(fmt)
    return formats


def validate_image_bytes(
    *,
    content: bytes,
    filename: str | None = None,
    declared_content_type: str | None = None,
    max_size_bytes: int = 10 * 1024 * 1024,
    allowed_mime_types: Sequence[str] | None = None,
) -> ValidatedImageUpload:
    """Validate uploaded image size, filename, MIME type, extension, and actual pixel decode.

    Preserves the exact original bytes without resizing or re-encoding so downstream
    defect detection and pixel measurements remain faithful to the captured image.
    """
    if max_size_bytes <= 0:
        raise ValueError("max_size_bytes must be positive")

    size_bytes = len(content)
    if size_bytes == 0:
        raise AppError(
            status_code=400,
            code="MALFORMED_IMAGE",
            message="Uploaded image file is empty.",
        )

    if size_bytes > max_size_bytes:
        raise AppError(
            status_code=413,
            code="FILE_TOO_LARGE",
            message=f"Uploaded image exceeds maximum allowed size of {max_size_bytes} bytes.",
        )

    sanitized_name, ext = _validate_and_sanitize_filename(filename)
    allowed_formats = _resolve_allowed_formats(allowed_mime_types)
    if not allowed_formats:
        raise ValueError("allowed_mime_types must enable at least one supported image format")

    declared_format: str | None = None
    if declared_content_type and declared_content_type.strip():
        normalized_mime = declared_content_type.split(";", 1)[0].strip().lower()
        declared_format = _MIME_TO_FORMAT.get(normalized_mime)
        if declared_format is None or declared_format not in allowed_formats:
            raise AppError(
                status_code=400,
                code="INVALID_FILE_TYPE",
                message="Unsupported image MIME type. Allowed types: JPEG, PNG, WebP.",
            )

    allowed_exts = {
        allowed_ext
        for fmt in allowed_formats
        for allowed_ext in _FORMAT_SPECS[fmt][2]
    }
    if ext and ext not in allowed_exts:
        raise AppError(
            status_code=400,
            code="INVALID_FILE_TYPE",
            message="Unsupported image file extension. Allowed extensions: .jpg, .jpeg, .png, .webp.",
        )

    previous_max_pixels = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    try:
        with Image.open(io.BytesIO(content)) as header_img:
            actual_format = (header_img.format or "").upper()
            width, height = header_img.size
            if width * height > MAX_IMAGE_PIXELS:
                raise AppError(
                    status_code=400,
                    code="MALFORMED_IMAGE",
                    message="Uploaded image dimensions exceed safe decoding limits.",
                )
            header_img.verify()

        if actual_format not in allowed_formats:
            raise AppError(
                status_code=400,
                code="INVALID_FILE_TYPE",
                message="Decoded image format is not permitted. Allowed formats: JPEG, PNG, WebP.",
            )

        canonical_mime, canonical_ext, fmt_exts = _FORMAT_SPECS[actual_format]

        # Reject disguised files whose declared MIME or extension disagrees with decoded bytes.
        if declared_format is not None and declared_format != actual_format:
            raise AppError(
                status_code=400,
                code="INVALID_FILE_TYPE",
                message="Uploaded file content does not match declared MIME type.",
            )
        if ext and ext not in fmt_exts:
            raise AppError(
                status_code=400,
                code="INVALID_FILE_TYPE",
                message="Uploaded file content does not match file extension.",
            )

        # Full pixel decode catches truncated streams and corrupt payloads that pass verify().
        with Image.open(io.BytesIO(content)) as pixel_img:
            pixel_img.load()
            width, height = pixel_img.size
    except AppError:
        raise
    except Image.DecompressionBombError as exc:
        raise AppError(
            status_code=400,
            code="MALFORMED_IMAGE",
            message="Uploaded image dimensions exceed safe decoding limits.",
        ) from exc
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise AppError(
            status_code=400,
            code="MALFORMED_IMAGE",
            message="Uploaded file is not a valid or decodable image.",
        ) from exc
    finally:
        Image.MAX_IMAGE_PIXELS = previous_max_pixels

    if width <= 0 or height <= 0:
        raise AppError(
            status_code=400,
            code="MALFORMED_IMAGE",
            message="Uploaded image has invalid dimensions.",
        )

    return ValidatedImageUpload(
        content=content,
        content_type=canonical_mime,
        image_format=actual_format,
        extension=canonical_ext,
        width=width,
        height=height,
        size_bytes=size_bytes,
        sha256=hashlib.sha256(content).hexdigest(),
        sanitized_filename=sanitized_name,
    )


async def read_and_validate_upload_file(
    upload_file: AsyncReadableUpload,
    *,
    max_size_bytes: int = 10 * 1024 * 1024,
    allowed_mime_types: Sequence[str] | None = None,
) -> ValidatedImageUpload:
    """Stream an upload up to max_size_bytes + 1 and validate before persisting."""
    if max_size_bytes <= 0:
        raise ValueError("max_size_bytes must be positive")

    buffer = bytearray()
    while True:
        remaining_limit = (max_size_bytes + 1) - len(buffer)
        chunk_size = min(_UPLOAD_READ_CHUNK_BYTES, remaining_limit)
        chunk = await upload_file.read(chunk_size)
        if not chunk:
            break
        buffer.extend(chunk)
        if len(buffer) > max_size_bytes:
            raise AppError(
                status_code=413,
                code="FILE_TOO_LARGE",
                message=f"Uploaded image exceeds maximum allowed size of {max_size_bytes} bytes.",
            )

    return validate_image_bytes(
        content=bytes(buffer),
        filename=upload_file.filename,
        declared_content_type=upload_file.content_type,
        max_size_bytes=max_size_bytes,
        allowed_mime_types=allowed_mime_types,
    )
