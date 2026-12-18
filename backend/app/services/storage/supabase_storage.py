"""Supabase Storage adapter for persistent cloud object storage."""

from __future__ import annotations

import hashlib
import logging
from typing import Any

from app.core.exceptions import AppError
from app.services.storage.base import (
    BUCKET_INSPECTION_EVIDENCE,
    BUCKET_INSPECTION_IMAGES,
    BUCKET_INSPECTION_REPORTS,
    BUCKET_REFERENCE_IMAGES,
    StorageBackend,
    StoredObject,
    split_bucket_and_object_key,
    validate_storage_key,
)

logger = logging.getLogger(__name__)

_DEFAULT_KNOWN_BUCKETS = (
    BUCKET_INSPECTION_IMAGES,
    BUCKET_REFERENCE_IMAGES,
    BUCKET_INSPECTION_EVIDENCE,
    BUCKET_INSPECTION_REPORTS,
)


class SupabaseStorageBackend(StorageBackend):
    """Object storage adapter backed by private Supabase Storage buckets."""

    provider_name = "supabase"

    def __init__(
        self,
        *,
        supabase_url: str | None = None,
        service_role_key: str | None = None,
        bucket: str = "inspection-media",
        known_buckets: tuple[str, ...] | set[str] | None = None,
        default_expires_in_seconds: int = 900,
        client: Any | None = None,
    ) -> None:
        if client is None and (not supabase_url or not service_role_key):
            raise ValueError(
                "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_BACKEND='supabase'."
            )
        self._supabase_url = supabase_url
        self._service_role_key = service_role_key
        self._bucket = bucket
        self._known_buckets = (
            tuple(known_buckets) if known_buckets is not None else _DEFAULT_KNOWN_BUCKETS
        )
        self._default_expires_in = default_expires_in_seconds
        self._client = client

    def _resolve_target(
        self, storage_key: str, explicit_bucket: str | None = None
    ) -> tuple[str, str, str]:
        safe_key = validate_storage_key(storage_key)
        if explicit_bucket:
            return safe_key, explicit_bucket, safe_key
        bucket_name, object_key = split_bucket_and_object_key(
            safe_key,
            known_buckets=self._known_buckets,
            default_bucket=self._bucket,
        )
        return safe_key, bucket_name, object_key

    def _get_bucket_client(self, bucket_name: str) -> Any:
        if self._client is None:
            try:
                from supabase import create_client
            except ImportError as exc:  # pragma: no cover - environment dependency guard
                raise AppError(
                    status_code=500,
                    code="INTERNAL_ERROR",
                    message="Supabase storage client package is not installed.",
                ) from exc
            self._client = create_client(self._supabase_url, self._service_role_key)
        return self._client.storage.from_(bucket_name)

    def put_bytes(
        self,
        storage_key: str,
        data: bytes,
        content_type: str,
        *,
        bucket: str | None = None,
    ) -> StoredObject:
        safe_key, bucket_name, object_key = self._resolve_target(storage_key, bucket)
        try:
            self._get_bucket_client(bucket_name).upload(
                path=object_key,
                file=data,
                file_options={"content-type": content_type, "upsert": "false"},
            )
        except AppError:
            raise
        except Exception as exc:
            logger.error("Supabase storage upload failed (%s): %s", bucket_name, exc.__class__.__name__)
            raise AppError(
                status_code=500,
                code="INTERNAL_ERROR",
                message="Failed to upload file to object storage.",
            ) from exc

        return StoredObject(
            storage_key=safe_key,
            content_type=content_type,
            size_bytes=len(data),
            sha256=hashlib.sha256(data).hexdigest(),
            provider="supabase",
            bucket=bucket_name,
            object_key=object_key,
        )

    def get_bytes(self, storage_key: str, *, bucket: str | None = None) -> bytes:
        _, bucket_name, object_key = self._resolve_target(storage_key, bucket)
        try:
            data = self._get_bucket_client(bucket_name).download(object_key)
        except AppError:
            raise
        except Exception as exc:
            logger.warning(
                "Supabase storage download failed (%s): %s", bucket_name, exc.__class__.__name__
            )
            raise AppError(
                status_code=404,
                code="RESOURCE_NOT_FOUND",
                message="Requested stored file was not found.",
            ) from exc
        if not isinstance(data, (bytes, bytearray)):
            raise AppError(
                status_code=500,
                code="INTERNAL_ERROR",
                message="Unexpected response from object storage.",
            )
        return bytes(data)

    def delete(self, storage_key: str, *, bucket: str | None = None) -> bool:
        _, bucket_name, object_key = self._resolve_target(storage_key, bucket)
        try:
            result = self._get_bucket_client(bucket_name).remove([object_key])
            return bool(result)
        except AppError:
            raise
        except Exception as exc:
            logger.error("Supabase storage delete failed (%s): %s", bucket_name, exc.__class__.__name__)
            raise AppError(
                status_code=500,
                code="INTERNAL_ERROR",
                message="Failed to delete file from object storage.",
            ) from exc

    def exists(self, storage_key: str, *, bucket: str | None = None) -> bool:
        _, bucket_name, object_key = self._resolve_target(storage_key, bucket)
        folder, _, filename = object_key.rpartition("/")
        try:
            entries = self._get_bucket_client(bucket_name).list(
                path=folder, options={"search": filename}
            )
        except Exception as exc:
            logger.warning(
                "Supabase storage list failed (%s): %s", bucket_name, exc.__class__.__name__
            )
            return False
        return any(
            isinstance(entry, dict) and entry.get("name") == filename for entry in (entries or [])
        )

    def get_signed_url(
        self,
        storage_key: str,
        expires_in_seconds: int | None = None,
        *,
        bucket: str | None = None,
    ) -> str:
        _, bucket_name, object_key = self._resolve_target(storage_key, bucket)
        ttl = expires_in_seconds if expires_in_seconds is not None else self._default_expires_in
        if ttl <= 0:
            raise ValueError("expires_in_seconds must be positive")
        try:
            res = self._get_bucket_client(bucket_name).create_signed_url(object_key, ttl)
        except AppError:
            raise
        except Exception as exc:
            logger.error(
                "Supabase signed URL generation failed (%s): %s",
                bucket_name,
                exc.__class__.__name__,
            )
            raise AppError(
                status_code=500,
                code="INTERNAL_ERROR",
                message="Failed to generate authorized download URL.",
            ) from exc

        if isinstance(res, dict):
            signed_url = res.get("signedURL") or res.get("signedUrl") or res.get("signed_url")
            if isinstance(signed_url, str) and signed_url:
                return signed_url
        raise AppError(
            status_code=500,
            code="INTERNAL_ERROR",
            message="Object storage did not return a valid signed URL.",
        )
