"""Storage adapter exports and configuration-driven factory."""

from __future__ import annotations

from app.core.config import Settings, get_settings
from app.services.storage.base import (
    BUCKET_INSPECTION_EVIDENCE,
    BUCKET_INSPECTION_IMAGES,
    BUCKET_INSPECTION_REPORTS,
    BUCKET_INSPECTION_VIDEOS,
    BUCKET_REFERENCE_IMAGES,
    StorageBackend,
    StoredObject,
    build_scoped_object_key,
    build_storage_key,
    split_bucket_and_object_key,
    validate_storage_key,
)
from app.services.storage.local_storage import LocalStorageBackend
from app.services.storage.supabase_storage import SupabaseStorageBackend

_storage_backend_instance: StorageBackend | None = None


def create_storage_backend(settings: Settings | None = None) -> StorageBackend:
    """Instantiate the configured storage backend without triggering network calls."""
    resolved = settings or get_settings()
    if resolved.STORAGE_BACKEND == "supabase":
        return SupabaseStorageBackend(
            supabase_url=resolved.SUPABASE_URL,
            service_role_key=resolved.SUPABASE_SERVICE_ROLE_KEY,
            bucket=resolved.SUPABASE_STORAGE_BUCKET,
            known_buckets=resolved.supabase_bucket_names,
            default_expires_in_seconds=resolved.SIGNED_URL_EXPIRE_SECONDS,
        )
    return LocalStorageBackend(
        base_dir=resolved.LOCAL_STORAGE_DIR,
        signing_secret=resolved.SECRET_KEY,
        default_expires_in_seconds=resolved.SIGNED_URL_EXPIRE_SECONDS,
    )


def get_storage_backend() -> StorageBackend:
    """Return cached StorageBackend instance for FastAPI dependencies."""
    global _storage_backend_instance
    if _storage_backend_instance is None:
        _storage_backend_instance = create_storage_backend()
    return _storage_backend_instance


def reset_storage_backend() -> None:
    """Clear cached storage adapter instance (used in tests)."""
    global _storage_backend_instance
    _storage_backend_instance = None


__all__ = [
    "BUCKET_INSPECTION_EVIDENCE",
    "BUCKET_INSPECTION_IMAGES",
    "BUCKET_INSPECTION_REPORTS",
    "BUCKET_INSPECTION_VIDEOS",
    "BUCKET_REFERENCE_IMAGES",
    "LocalStorageBackend",
    "StorageBackend",
    "StoredObject",
    "SupabaseStorageBackend",
    "build_scoped_object_key",
    "build_storage_key",
    "create_storage_backend",
    "get_storage_backend",
    "reset_storage_backend",
    "split_bucket_and_object_key",
    "validate_storage_key",
]
