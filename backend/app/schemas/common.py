"""Shared response, error, pagination, and health schemas matching API_CONTRACT.md."""

from __future__ import annotations

from typing import Any, Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class PaginationMeta(BaseModel):
    """Standard pagination metadata for list endpoints."""

    page: int = Field(ge=1)
    page_size: int = Field(ge=1, le=100)
    total: int = Field(ge=0)
    total_pages: int = Field(ge=0)


def build_pagination_meta(*, page: int, page_size: int, total: int) -> PaginationMeta:
    """Build consistent pagination metadata (total_pages=0 for an empty collection)."""
    if page < 1 or page_size < 1 or page_size > 100 or total < 0:
        raise ValueError("Invalid pagination inputs")
    total_pages = (total + page_size - 1) // page_size if total > 0 else 0
    return PaginationMeta(page=page, page_size=page_size, total=total, total_pages=total_pages)


class ResponseMeta(BaseModel):
    """Optional response metadata carrying request correlation and pagination."""

    request_id: str | None = None
    pagination: PaginationMeta | None = None


class ApiEnvelope(BaseModel, Generic[T]):
    """Standard success response envelope: { data, meta? }."""

    data: T
    meta: ResponseMeta | None = None


class ApiErrorBody(BaseModel):
    """Inner error structure matching Shared Contract v1.0."""

    code: str
    message: str
    details: Any | None = None


class ApiErrorResponse(BaseModel):
    """Standard error response envelope: { error: { code, message, details? }, request_id }."""

    error: ApiErrorBody
    request_id: str


class DatabaseHealth(BaseModel):
    """Database connectivity status without exposing connection details."""

    status: str
    detail: str | None = None


class ModelReadiness(BaseModel):
    """Honest health of configured AI/ML artifacts (never fabricates readiness or paths)."""

    status: str
    yolo: str
    patchcore: str


class HealthData(BaseModel):
    """Payload returned inside GET /health."""

    status: str
    service: str
    version: str
    environment: str
    api_v1_prefix: str
    database: DatabaseHealth
    models: ModelReadiness
