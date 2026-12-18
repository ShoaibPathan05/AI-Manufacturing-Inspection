"""Abstract object storage interface and safe storage key helpers."""

from __future__ import annotations

import re
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass

from app.core.exceptions import AppError

BUCKET_INSPECTION_IMAGES = "inspection-images"
BUCKET_REFERENCE_IMAGES = "reference-images"
BUCKET_INSPECTION_EVIDENCE = "inspection-evidence"
BUCKET_INSPECTION_REPORTS = "inspection-reports"
BUCKET_INSPECTION_VIDEOS = "inspection-videos"

_KEY_SEGMENT_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
_PREFIX_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*(?:/[A-Za-z0-9][A-Za-z0-9_-]*)*$")
_EXT_RE = re.compile(r"^[a-z0-9]{1,10}$")


@dataclass(frozen=True, slots=True)
class StoredObject:
    """Metadata describing an object persisted in configured storage."""

    storage_key: str
    content_type: str
    size_bytes: int
    sha256: str
    provider: str = "local"
    bucket: str = "inspection-media"
    object_key: str | None = None

    def __post_init__(self) -> None:
        if self.object_key is None:
            object.__setattr__(self, "object_key", self.storage_key)


def validate_storage_key(storage_key: str) -> str:
    """Validate and normalize a relative POSIX storage key against traversal attacks."""
    if not isinstance(storage_key, str) or not storage_key or "\x00" in storage_key:
        raise AppError(
            status_code=400,
            code="VALIDATION_ERROR",
            message="Invalid storage key.",
        )

    if storage_key.startswith(("/", "\\")) or "\\" in storage_key or ":" in storage_key:
        raise AppError(
            status_code=400,
            code="VALIDATION_ERROR",
            message="Invalid storage key format.",
        )

    segments = storage_key.split("/")
    for segment in segments:
        if not segment or segment in {".", ".."} or not _KEY_SEGMENT_RE.match(segment):
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="Storage key contains disallowed path segments.",
            )

    normalized = "/".join(segments)
    if len(normalized) > 512:
        raise AppError(
            status_code=400,
            code="VALIDATION_ERROR",
            message="Storage key exceeds maximum allowed length.",
        )
    return normalized


def build_storage_key(prefix: str, extension: str) -> str:
    """Generate a UUID-based storage key so client filenames never influence paths."""
    cleaned_prefix = prefix.strip().strip("/")
    if not _PREFIX_RE.match(cleaned_prefix):
        raise ValueError(f"Invalid storage key prefix: {prefix!r}")

    cleaned_ext = extension.strip().lstrip(".").lower()
    if not _EXT_RE.match(cleaned_ext):
        raise ValueError(f"Invalid file extension for storage key: {extension!r}")

    return validate_storage_key(f"{cleaned_prefix}/{uuid.uuid4()}.{cleaned_ext}")


def build_scoped_object_key(bucket: str, relative_object_key: str) -> str:
    """Build canonical `<bucket>/<object_key>` storage key safely without client filenames."""
    clean_bucket = bucket.strip().strip("/")
    if not clean_bucket or "/" in clean_bucket:
        raise ValueError(f"Invalid storage bucket name: {bucket!r}")
    safe_rel = validate_storage_key(relative_object_key.lstrip("/"))
    return validate_storage_key(f"{clean_bucket}/{safe_rel}")


def split_bucket_and_object_key(
    storage_key: str,
    *,
    known_buckets: set[str] | tuple[str, ...],
    default_bucket: str,
) -> tuple[str, str]:
    """Extract (bucket, object_key) from prefixed `<bucket>/<object_key>` keys cleanly."""
    safe_key = validate_storage_key(storage_key)
    first, sep, rest = safe_key.partition("/")
    if sep and first in known_buckets and rest:
        return first, rest
    return default_bucket, safe_key


class StorageBackend(ABC):
    """Contract implemented by local development and cloud object storage adapters."""

    provider_name: str = "unknown"

    @abstractmethod
    def put_bytes(self, storage_key: str, data: bytes, content_type: str) -> StoredObject:
        """Persist raw bytes under storage_key and return stored object metadata."""

    @abstractmethod
    def get_bytes(self, storage_key: str) -> bytes:
        """Retrieve raw bytes for storage_key or raise AppError(404) if absent."""

    @abstractmethod
    def delete(self, storage_key: str) -> bool:
        """Delete storage_key if present; return True when deleted, False if absent."""

    @abstractmethod
    def exists(self, storage_key: str) -> bool:
        """Return True when storage_key exists in the backing store."""

    @abstractmethod
    def get_signed_url(self, storage_key: str, expires_in_seconds: int | None = None) -> str:
        """Return a time-limited authorized access URL without exposing internal disk paths."""
