"""Idempotent CLI helper to create private Supabase Storage buckets and verify live ops."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import get_settings  # noqa: E402
from app.services.storage.supabase_storage import SupabaseStorageBackend  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Create/verify private Supabase Storage buckets")
    parser.add_argument(
        "--verify-roundtrip",
        action="store_true",
        help="Run a non-destructive upload/signed-url/download/delete verification object test",
    )
    args = parser.parse_args()

    settings = get_settings()
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        print(
            "BLOCKED: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env "
            "before creating or verifying live Supabase Storage buckets."
        )
        return 2

    from supabase import create_client

    client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)
    existing = {b.name for b in (client.storage.list_buckets() or [])}
    bucket_specs = [
        (settings.SUPABASE_BUCKET_INSPECTION_IMAGES, ["image/jpeg", "image/png", "image/webp"]),
        (settings.SUPABASE_BUCKET_REFERENCE_IMAGES, ["image/jpeg", "image/png", "image/webp"]),
        (settings.SUPABASE_BUCKET_INSPECTION_EVIDENCE, ["image/jpeg", "image/png", "image/webp"]),
        (settings.SUPABASE_BUCKET_INSPECTION_REPORTS, ["application/pdf"]),
    ]

    for bucket_name, allowed_mimes in bucket_specs:
        if bucket_name in existing:
            print(f"OK (exists): private bucket '{bucket_name}'")
            continue
        client.storage.create_bucket(
            bucket_name,
            options={
                "public": False,
                "file_size_limit": settings.max_upload_size_bytes,
                "allowed_mime_types": allowed_mimes,
            },
        )
        print(f"CREATED: private bucket '{bucket_name}' (public=False)")

    if args.verify_roundtrip:
        adapter = SupabaseStorageBackend(
            supabase_url=settings.SUPABASE_URL,
            service_role_key=settings.SUPABASE_SERVICE_ROLE_KEY,
            bucket=settings.SUPABASE_STORAGE_BUCKET,
            known_buckets=settings.supabase_bucket_names,
            default_expires_in_seconds=settings.SIGNED_URL_EXPIRE_SECONDS,
            client=client,
        )
        probe_key = f"{settings.SUPABASE_BUCKET_INSPECTION_EVIDENCE}/_healthcheck/verify.png"
        payload = b"\x89PNG\r\n\x1a\nverify"
        adapter.put_bytes(probe_key, payload, "image/png")
        signed = adapter.get_signed_url(probe_key, expires_in_seconds=60)
        fetched = adapter.get_bytes(probe_key)
        deleted = adapter.delete(probe_key)
        assert fetched == payload
        assert signed.startswith("https://")
        assert deleted is True
        print("VERIFIED: Live Supabase multi-bucket upload/download/signed-url/delete roundtrip passed.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
