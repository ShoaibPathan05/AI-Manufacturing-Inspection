"""Local signed-storage media retrieval endpoint (STG-01, STORAGE_BACKEND='local' only)."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Query, Response
from starlette.concurrency import run_in_threadpool

from app.api.deps import StorageDep
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.services.storage.base import validate_storage_key
from app.services.storage.local_storage import LocalStorageBackend

router = APIRouter(prefix="/storage", tags=["Storage"])

_CONTENT_TYPES: dict[str, str] = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
}


@router.get(
    "/{storage_key:path}",
    summary="Retrieve a locally stored media/report object via signed URL",
    responses={
        200: {"description": "Authorized stored bytes"},
        400: {"description": "Invalid or unsafe storage key"},
        403: {"description": "Invalid or expired signature"},
        404: {"description": "Stored object unavailable or local storage disabled"},
    },
)
async def download_signed_local_object(
    storage_key: str,
    expires: Annotated[int, Query(description="Unix expiration timestamp")],
    signature: Annotated[str, Query(min_length=1, max_length=128, description="Hex HMAC-SHA256 signature")],
    storage: StorageDep,
) -> Response:
    """Serve local stored bytes only after key validation and HMAC signature verification."""
    settings = get_settings()
    if settings.STORAGE_BACKEND != "local" or not isinstance(storage, LocalStorageBackend):
        raise AppError(
            status_code=404,
            code="RESOURCE_NOT_FOUND",
            message="Local storage retrieval route is only active when STORAGE_BACKEND='local'.",
        )

    safe_key = validate_storage_key(storage_key)
    if not storage.verify_signed_url_signature(
        safe_key,
        expires_at=expires,
        signature=signature,
    ):
        raise AppError(
            status_code=403,
            code="FORBIDDEN",
            message="Signed URL is invalid or has expired.",
        )

    payload = await run_in_threadpool(storage.get_bytes, safe_key)
    ext = Path(safe_key).suffix.lower()
    content_type = _CONTENT_TYPES.get(ext, "application/octet-stream")
    remaining = max(0, expires - int(time.time()))
    filename = Path(safe_key).name
    disposition = "inline" if content_type in _CONTENT_TYPES.values() else "attachment"

    return Response(
        content=payload,
        media_type=content_type,
        headers={
            "Cache-Control": f"private, max-age={remaining}",
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
