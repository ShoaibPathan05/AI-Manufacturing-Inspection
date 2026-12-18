"""Unit and security tests for BE-10 image upload validation and object storage adapters."""

from __future__ import annotations

import hashlib
import io
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from PIL import Image
from pydantic import ValidationError

from app.core.config import Settings
from app.core.exceptions import AppError
from app.services.inspections.upload_validator import (
    read_and_validate_upload_file,
    validate_image_bytes,
)
from app.services.storage import (
    LocalStorageBackend,
    SupabaseStorageBackend,
    build_storage_key,
    create_storage_backend,
    validate_storage_key,
)


def _make_image_bytes(fmt: str = "PNG", size: tuple[int, int] = (32, 24), color=(10, 120, 200)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", size, color=color)
    img.save(buf, format=fmt)
    return buf.getvalue()


class _FakeUploadFile:
    def __init__(self, content: bytes, filename: str | None, content_type: str | None) -> None:
        self._stream = io.BytesIO(content)
        self.filename = filename
        self.content_type = content_type

    async def read(self, size: int = -1) -> bytes:
        return self._stream.read(size)


def test_validate_image_bytes_accepts_jpeg_png_webp_and_preserves_bytes() -> None:
    cases = [
        ("JPEG", "part.jpg", "image/jpeg", ".jpg"),
        ("JPEG", "part.jpeg", "image/jpeg", ".jpg"),
        ("PNG", "part.png", "image/png", ".png"),
        ("WEBP", "part.webp", "image/webp", ".webp"),
    ]
    for fmt, filename, mime, expected_ext in cases:
        raw = _make_image_bytes(fmt=fmt, size=(40, 30))
        result = validate_image_bytes(
            content=raw,
            filename=filename,
            declared_content_type=mime,
            max_size_bytes=1024 * 1024,
        )
        assert result.content == raw
        assert result.content_type == mime
        assert result.image_format == fmt
        assert result.extension == expected_ext
        assert (result.width, result.height) == (40, 30)
        assert result.size_bytes == len(raw)
        assert result.sha256 == hashlib.sha256(raw).hexdigest()


@pytest.mark.parametrize(
    ("content", "filename", "mime", "max_bytes", "expected_status", "expected_code"),
    [
        (b"", "empty.png", "image/png", 1024, 400, "MALFORMED_IMAGE"),
        (_make_image_bytes("PNG"), "big.png", "image/png", 10, 413, "FILE_TOO_LARGE"),
        (_make_image_bytes("PNG"), "../../evil.png", "image/png", 100_000, 400, "INVALID_FILE_TYPE"),
        (_make_image_bytes("PNG"), "sub/dir.png", "image/png", 100_000, 400, "INVALID_FILE_TYPE"),
        (_make_image_bytes("PNG"), "bad\\win.png", "image/png", 100_000, 400, "INVALID_FILE_TYPE"),
        (_make_image_bytes("PNG"), "shell.php", "image/png", 100_000, 400, "INVALID_FILE_TYPE"),
        (b"<svg></svg>", "vector.svg", "image/svg+xml", 100_000, 400, "INVALID_FILE_TYPE"),
        (_make_image_bytes("PNG"), "disguised.jpg", "image/jpeg", 100_000, 400, "INVALID_FILE_TYPE"),
        (_make_image_bytes("PNG"), "mismatch.png", "image/jpeg", 100_000, 400, "INVALID_FILE_TYPE"),
        (b"not-actually-an-image", "fake.jpg", "image/jpeg", 100_000, 400, "MALFORMED_IMAGE"),
    ],
)
def test_validate_image_bytes_rejects_invalid_and_unsafe_uploads(
    content: bytes,
    filename: str,
    mime: str,
    max_bytes: int,
    expected_status: int,
    expected_code: str,
) -> None:
    with pytest.raises(AppError) as exc_info:
        validate_image_bytes(
            content=content,
            filename=filename,
            declared_content_type=mime,
            max_size_bytes=max_bytes,
        )
    assert exc_info.value.status_code == expected_status
    assert exc_info.value.code == expected_code


def test_validate_image_bytes_rejects_truncated_png() -> None:
    valid_png = _make_image_bytes("PNG", size=(64, 64))
    truncated = valid_png[: len(valid_png) // 2]
    with pytest.raises(AppError) as exc_info:
        validate_image_bytes(
            content=truncated,
            filename="truncated.png",
            declared_content_type="image/png",
            max_size_bytes=100_000,
        )
    assert exc_info.value.status_code == 400
    assert exc_info.value.code == "MALFORMED_IMAGE"


def test_validate_image_bytes_enforces_configured_mime_subset() -> None:
    webp_bytes = _make_image_bytes("WEBP")
    with pytest.raises(AppError) as exc_info:
        validate_image_bytes(
            content=webp_bytes,
            filename="sample.webp",
            declared_content_type="image/webp",
            allowed_mime_types=["image/png", "image/jpeg"],
        )
    assert exc_info.value.status_code == 400
    assert exc_info.value.code == "INVALID_FILE_TYPE"


@pytest.mark.asyncio
async def test_read_and_validate_upload_file_streams_and_rejects_oversized() -> None:
    raw = _make_image_bytes("PNG", size=(16, 16))
    ok_upload = _FakeUploadFile(raw, "capture.png", "image/png")
    validated = await read_and_validate_upload_file(ok_upload, max_size_bytes=len(raw))
    assert validated.content == raw
    assert validated.sanitized_filename == "capture.png"

    oversized_upload = _FakeUploadFile(raw, "capture.png", "image/png")
    with pytest.raises(AppError) as exc_info:
        await read_and_validate_upload_file(oversized_upload, max_size_bytes=len(raw) - 1)
    assert exc_info.value.status_code == 413
    assert exc_info.value.code == "FILE_TOO_LARGE"


def test_storage_key_generation_and_traversal_rejection() -> None:
    key = build_storage_key("inspections/2026", ".JPG")
    assert key.startswith("inspections/2026/")
    assert key.endswith(".jpg")
    assert validate_storage_key(key) == key

    for bad_key in ("", "../secret.jpg", "a/../../b.jpg", "/etc/passwd", "C:/win.jpg", "a\\b.jpg", "a\x00.png"):
        with pytest.raises(AppError) as exc_info:
            validate_storage_key(bad_key)
        assert exc_info.value.status_code == 400
        assert exc_info.value.code == "VALIDATION_ERROR"


def test_local_storage_roundtrip_signed_url_and_no_path_leak(tmp_path: Path) -> None:
    storage = LocalStorageBackend(
        base_dir=tmp_path / "media",
        signing_secret="local-test-signing-secret-123456",
        default_expires_in_seconds=300,
    )
    raw = _make_image_bytes("PNG")
    key = build_storage_key("inspections", ".png")

    stored = storage.put_bytes(key, raw, "image/png")
    assert stored.storage_key == key
    assert stored.size_bytes == len(raw)
    assert stored.sha256 == hashlib.sha256(raw).hexdigest()
    assert storage.exists(key) is True
    assert storage.get_bytes(key) == raw

    signed_url = storage.get_signed_url(key, expires_in_seconds=120)
    assert str(tmp_path) not in signed_url
    assert signed_url.startswith(f"/api/v1/storage/{key}?expires=")
    query = signed_url.split("?", 1)[1]
    params = dict(pair.split("=", 1) for pair in query.split("&"))
    expires_at = int(params["expires"])
    sig = params["signature"]
    assert storage.verify_signed_url_signature(key, expires_at=expires_at, signature=sig) is True
    assert (
        storage.verify_signed_url_signature(
            key,
            expires_at=expires_at,
            signature=sig,
            now_timestamp=int(time.time()) + 600,
        )
        is False
    )
    assert storage.verify_signed_url_signature(key, expires_at=expires_at, signature="deadbeef") is False

    assert storage.delete(key) is True
    assert storage.exists(key) is False
    assert storage.delete(key) is False

    with pytest.raises(AppError) as exc_info:
        storage.get_bytes(key)
    assert exc_info.value.status_code == 404
    assert exc_info.value.code == "RESOURCE_NOT_FOUND"
    assert str(tmp_path) not in exc_info.value.message


def test_supabase_storage_adapter_with_mock_client_and_settings_validation(tmp_path: Path) -> None:
    bucket_mock = MagicMock()
    bucket_mock.download.return_value = b"img-bytes"
    bucket_mock.remove.return_value = [{"name": "a.png"}]
    bucket_mock.list.return_value = [{"name": "a.png"}]
    bucket_mock.create_signed_url.return_value = {"signedURL": "https://supabase.example/signed/a.png"}
    fake_client = SimpleNamespace(storage=SimpleNamespace(from_=lambda _bucket: bucket_mock))

    adapter = SupabaseStorageBackend(
        bucket="inspection-media",
        default_expires_in_seconds=600,
        client=fake_client,
    )
    stored = adapter.put_bytes("inspections/a.png", b"img-bytes", "image/png")
    assert stored.storage_key == "inspections/a.png"
    assert adapter.get_bytes("inspections/a.png") == b"img-bytes"
    assert adapter.exists("inspections/a.png") is True
    assert adapter.get_signed_url("inspections/a.png") == "https://supabase.example/signed/a.png"
    assert adapter.delete("inspections/a.png") is True

    # Failure from client must not leak secret internals.
    bucket_mock.download.side_effect = RuntimeError("service_role_key=super-secret")
    with pytest.raises(AppError) as exc_info:
        adapter.get_bytes("inspections/missing.png")
    assert exc_info.value.status_code == 404
    assert "super-secret" not in exc_info.value.message

    # Factory creates local adapter by default.
    local_settings = Settings(
        _env_file=None,
        APP_ENV="test",
        DATABASE_URL="postgresql+psycopg2://u:p@localhost:5432/db",
        SECRET_KEY="test-secret-key-at-least-32-chars",
        STORAGE_BACKEND="local",
        LOCAL_STORAGE_DIR=tmp_path / "factory_storage",
    )
    assert isinstance(create_storage_backend(local_settings), LocalStorageBackend)

    # Supabase credentials are enforced in production.
    with pytest.raises(ValidationError, match="SUPABASE_URL"):
        Settings(
            _env_file=None,
            APP_ENV="production",
            DATABASE_URL="postgresql+psycopg2://u:p@localhost:5432/db",
            SECRET_KEY="prod-secret-key-without-placeholder-value",
            STORAGE_BACKEND="supabase",
        )
