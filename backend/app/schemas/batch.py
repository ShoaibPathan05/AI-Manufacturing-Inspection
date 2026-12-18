"""Pydantic v2 request and response schemas for Production Batches (OQ-02 & OQ-03)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class BatchCreate(BaseModel):
    """Payload for POST /api/v1/batches."""

    product_id: uuid.UUID
    batch_code: str = Field(min_length=1, max_length=100)
    production_line_id: uuid.UUID | None = None
    planned_quantity: int | None = Field(default=None, ge=1, le=10_000_000)
    status: Literal["planned", "active", "completed", "cancelled"] = "active"
    started_at: datetime | None = None
    completed_at: datetime | None = None

    @field_validator("batch_code")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("batch_code must not be blank.")
        return cleaned

    @model_validator(mode="after")
    def validate_chronology(self) -> BatchCreate:
        if self.started_at and self.completed_at and self.completed_at < self.started_at:
            raise ValueError("completed_at must not be earlier than started_at.")
        return self


class BatchOut(BaseModel):
    """Response DTO for GET/POST /api/v1/batches."""

    batch_id: uuid.UUID
    factory_id: uuid.UUID | None
    product_id: uuid.UUID
    product_code: str | None = None
    product_name: str | None = None
    batch_code: str
    production_line_id: uuid.UUID | None
    planned_quantity: int | None
    status: str
    started_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
