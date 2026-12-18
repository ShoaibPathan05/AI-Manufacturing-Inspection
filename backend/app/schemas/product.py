"""Pydantic v2 request and response schemas for Product profiles and Reference Images."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator

from app.models.enums import ReferenceProfileStatus


class ProductCreate(BaseModel):
    """Payload for creating a Product inspection profile."""

    product_code: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=200)
    category: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    inspection_criteria: dict[str, Any] = Field(default_factory=dict)
    active: bool = True

    @field_validator("product_code", "name")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be blank.")
        return cleaned

    @field_validator("category")
    @classmethod
    def strip_optional_category(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ProductUpdate(BaseModel):
    """Partial update payload for PATCH /api/v1/products/{product_id}."""

    product_code: str | None = Field(default=None, min_length=1, max_length=100)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    category: str | None = Field(default=None, max_length=100)
    description: str | None = Field(default=None, max_length=2000)
    inspection_criteria: dict[str, Any] | None = None
    active: bool | None = None

    @field_validator("product_code", "name")
    @classmethod
    def strip_non_empty_if_set(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be blank when provided.")
        return cleaned


class ReferenceImageOut(BaseModel):
    """Reference image metadata returned in REF-01 and product detail responses."""

    reference_image_id: uuid.UUID
    storage_key: str
    image_type: str
    content_type: str | None = None
    size_bytes: int | None = None
    width: int | None = None
    height: int | None = None
    sha256: str | None = None
    image_url: str
    created_at: datetime


class ProductOut(BaseModel):
    """Summary/profile view of a Product."""

    product_id: uuid.UUID
    factory_id: uuid.UUID | None
    product_code: str
    name: str
    category: str | None
    description: str | None
    inspection_criteria: dict[str, Any]
    reference_profile_status: ReferenceProfileStatus
    reference_image_count: int
    active: bool
    created_at: datetime
    updated_at: datetime


class ProductDetailOut(ProductOut):
    """Detailed view of a Product including signed reference image URLs."""

    reference_images: list[ReferenceImageOut] = Field(default_factory=list)


class ReferenceImageUploadData(BaseModel):
    """Payload returned by POST /api/v1/products/{product_id}/reference-images (201 Created)."""

    product_id: uuid.UUID
    uploaded_count: int
    reference_profile_status: ReferenceProfileStatus
    images: list[ReferenceImageOut]


class ProductDeleteData(BaseModel):
    """Payload returned by DELETE /api/v1/products/{product_id}."""

    deleted: bool
    product_id: uuid.UUID
