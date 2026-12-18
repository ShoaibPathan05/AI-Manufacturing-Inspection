"""Shared FastAPI dependencies for database sessions, storage, auth context, and pagination."""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.security import CurrentContext, ensure_role, resolve_context_from_request
from app.db.session import get_db
from app.services.storage import StorageBackend, get_storage_backend


class PaginationParams(BaseModel):
    """Standard list pagination parameters matching API_CONTRACT.md."""

    page: int
    page_size: int

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


def get_pagination(
    page: Annotated[int, Query(ge=1, description="1-based page number")] = 1,
    page_size: Annotated[int, Query(ge=1, le=100, description="Items per page (max 100)")] = 20,
) -> PaginationParams:
    """Resolve validated pagination query parameters."""
    return PaginationParams(page=page, page_size=page_size)


def get_request_id(request: Request) -> str:
    """Return the request correlation ID assigned by middleware."""
    return getattr(request.state, "request_id", "req-unknown")


def get_current_context(request: Request) -> CurrentContext:
    """Resolve CurrentContext (demo mode by default per OQ-01, extensible to JWT)."""
    return resolve_context_from_request(request)


def require_roles(*allowed_roles: str) -> Callable[[CurrentContext], CurrentContext]:
    """Return a FastAPI dependency requiring one of the specified roles."""

    def _guard(ctx: CurrentContext = Depends(get_current_context)) -> CurrentContext:
        return ensure_role(ctx, *allowed_roles)

    return _guard


DBSession = Annotated[Session, Depends(get_db)]
PaginationDep = Annotated[PaginationParams, Depends(get_pagination)]
RequestIdDep = Annotated[str, Depends(get_request_id)]
StorageDep = Annotated[StorageBackend, Depends(get_storage_backend)]
CurrentContextDep = Annotated[CurrentContext, Depends(get_current_context)]
SupervisorContextDep = Annotated[CurrentContext, Depends(require_roles("admin", "supervisor"))]
ReviewerContextDep = Annotated[
    CurrentContext, Depends(require_roles("admin", "supervisor", "inspector"))
]
