"""Safe local filesystem storage adapter for isolated development and testing."""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import tempfile
import time
from pathlib import Path
from urllib.parse import quote

from app.core.exceptions import AppError
from app.services.storage.base import (
    BUCKET_INSPECTION_EVIDENCE,
    BUCKET_INSPECTION_IMAGES,
    BUCKET_INSPECTION_REPORTS,
    BUCKET_INSPECTION_VIDEOS,
    BUCKET_REFERENCE_IMAGES,
    StorageBackend,
    StoredObject,
    split_bucket_and_object_key,
    validate_storage_key,
)

logger = logging.getLogger(__name__)

_LOCAL_KNOWN_BUCKETS = (
    BUCKET_INSPECTION_IMAGES,
    BUCKET_REFERENCE_IMAGES,
    BUCKET_INSPECTION_EVIDENCE,
    BUCKET_INSPECTION_REPORTS,
    BUCKET_INSPECTION_VIDEOS,
)


class LocalStorageBackend(StorageBackend):
    """Filesystem storage rooted inside base_dir with strict traversal and symlink guards."""

    provider_name = "local"

    def __init__(
        self,
        *,
        base_dir: Path,
        signing_secret: str,
        default_expires_in_seconds: int = 900,
        url_prefix: str = "/api/v1/storage",
    ) -> None:
        if not signing_secret:
            raise ValueError("signing_secret must be non-empty for LocalStorageBackend")
        self._base_dir = Path(base_dir).resolve()
        self._signing_secret = signing_secret.encode("utf-8")
        self._default_expires_in = default_expires_in_seconds
        self._url_prefix = url_prefix.rstrip("/")
        self._base_dir.mkdir(parents=True, exist_ok=True)

    @property
    def base_dir(self) -> Path:
        return self._base_dir

    def _resolve_safe_path(self, storage_key: str) -> tuple[str, Path]:
        safe_key = validate_storage_key(storage_key)
        candidate = (self._base_dir / Path(*safe_key.split("/"))).resolve()
        try:
            candidate.relative_to(self._base_dir)
        except ValueError as exc:
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="Storage key resolves outside allowed storage root.",
            ) from exc
        if candidate == self._base_dir:
            raise AppError(
                status_code=400,
                code="VALIDATION_ERROR",
                message="Storage key must reference a file.",
            )
        return safe_key, candidate

    @staticmethod
    def _fs_path(path: Path) -> str:
        raw = str(path)
        if os.name == "nt" and len(raw) >= 240 and not raw.startswith("\\\\?\\"):
            return "\\\\?\\" + raw
        return raw

    def put_bytes(self, storage_key: str, data: bytes, content_type: str) -> StoredObject:
        safe_key, target_path = self._resolve_safe_path(storage_key)
        fs_parent = self._fs_path(target_path.parent)
        fs_target = self._fs_path(target_path)
        os.makedirs(fs_parent, exist_ok=True)

        # Write atomically inside the destination directory so readers never observe partial files.
        fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", dir=fs_parent)
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
            os.replace(tmp_name, fs_target)
        except OSError as exc:
            if os.path.exists(tmp_name):
                try:
                    os.unlink(tmp_name)
                except OSError:
                    pass
            logger.error("Local storage write failed: %s", exc.__class__.__name__)
            raise AppError(
                status_code=500,
                code="INTERNAL_ERROR",
                message="Failed to persist file to storage.",
            ) from exc

        digest = hashlib.sha256(data).hexdigest()
        bucket_name, object_key = split_bucket_and_object_key(
            safe_key,
            known_buckets=_LOCAL_KNOWN_BUCKETS,
            default_bucket="local",
        )
        return StoredObject(
            storage_key=safe_key,
            content_type=content_type,
            size_bytes=len(data),
            sha256=digest,
            provider="local",
            bucket=bucket_name,
            object_key=object_key,
        )

    def get_bytes(self, storage_key: str) -> bytes:
        _, target_path = self._resolve_safe_path(storage_key)
        fs_target = self._fs_path(target_path)
        if not os.path.isfile(fs_target):
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Requested stored file was not found.",
            )
        try:
            with open(fs_target, "rb") as handle:
                return handle.read()
        except OSError as exc:
            logger.error("Local storage read failed: %s", exc.__class__.__name__)
            raise AppError(
                status_code=500,
                code="INTERNAL_ERROR",
                message="Failed to read file from storage.",
            ) from exc

    def delete(self, storage_key: str) -> bool:
        _, target_path = self._resolve_safe_path(storage_key)
        fs_target = self._fs_path(target_path)
        if not os.path.isfile(fs_target):
            return False
        try:
            os.unlink(fs_target)
            return True
        except OSError as exc:
            logger.error("Local storage delete failed: %s", exc.__class__.__name__)
            raise AppError(
                status_code=500,
                code="INTERNAL_ERROR",
                message="Failed to delete file from storage.",
            ) from exc

    def exists(self, storage_key: str) -> bool:
        _, target_path = self._resolve_safe_path(storage_key)
        return os.path.isfile(self._fs_path(target_path))

    def _compute_signature(self, safe_key: str, expires_at: int) -> str:
        payload = f"{safe_key}:{expires_at}".encode("utf-8")
        return hmac.new(self._signing_secret, payload, hashlib.sha256).hexdigest()

    def get_signed_url(self, storage_key: str, expires_in_seconds: int | None = None) -> str:
        safe_key, _ = self._resolve_safe_path(storage_key)
        ttl = expires_in_seconds if expires_in_seconds is not None else self._default_expires_in
        if ttl <= 0:
            raise ValueError("expires_in_seconds must be positive")
        expires_at = int(time.time()) + ttl
        sig = self._compute_signature(safe_key, expires_at)
        encoded_key = quote(safe_key, safe="/")
        return f"{self._url_prefix}/{encoded_key}?expires={expires_at}&signature={sig}"

    def verify_signed_url_signature(
        self,
        storage_key: str,
        *,
        expires_at: int,
        signature: str,
        now_timestamp: int | None = None,
    ) -> bool:
        """Verify HMAC signature and expiry for a local signed URL."""
        safe_key = validate_storage_key(storage_key)
        current_ts = int(time.time()) if now_timestamp is None else now_timestamp
        if expires_at < current_ts:
            return False
        expected = self._compute_signature(safe_key, expires_at)
        return hmac.compare_digest(expected, signature)
