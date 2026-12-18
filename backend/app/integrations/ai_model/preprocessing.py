"""Deterministic image decoding, EXIF normalization, and RGB preparation for AI inference."""

from __future__ import annotations

import io

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.exceptions import AppError
from app.integrations.ai_model.contracts import PreprocessedImage


def preprocess_image_bytes(raw_bytes: bytes) -> PreprocessedImage:
    """Decode validated image bytes with EXIF transpose into 3-channel RGB NumPy array.

    Original bytes remain untouched; geometry uses EXIF-normalized orientation so bbox
    coordinates align consistently with browser rendering.
    """
    if not raw_bytes:
        raise AppError(
            status_code=400,
            code="MALFORMED_IMAGE",
            message="Cannot preprocess empty image payload.",
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            image_format = (img.format or "UNKNOWN").upper()
            transposed = ImageOps.exif_transpose(img)
            rgb = transposed.convert("RGB")
            width, height = rgb.size
            rgb_array = np.asarray(rgb, dtype=np.uint8)
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise AppError(
            status_code=400,
            code="MALFORMED_IMAGE",
            message="Failed to decode image for inference preprocessing.",
        ) from exc

    if width <= 0 or height <= 0:
        raise AppError(
            status_code=400,
            code="MALFORMED_IMAGE",
            message="Image dimensions must be positive.",
        )

    return PreprocessedImage(
        original_bytes=raw_bytes,
        rgb_array=rgb_array,
        width=width,
        height=height,
        image_format=image_format,
    )
