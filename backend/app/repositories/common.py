"""Shared repository query pagination helper."""

from __future__ import annotations

from typing import Any

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.schemas.common import PaginationMeta, build_pagination_meta


def paginate_scalars(
    db: Session,
    stmt: Select[Any],
    *,
    page: int,
    page_size: int,
) -> tuple[list[Any], PaginationMeta]:
    """Execute a scalar select statement with consistent total count and pagination metadata."""
    count_stmt = select(func.count()).select_from(stmt.order_by(None).subquery())
    total = int(db.scalar(count_stmt) or 0)
    offset = (page - 1) * page_size
    rows = list(db.scalars(stmt.offset(offset).limit(page_size)).all())
    meta = build_pagination_meta(page=page, page_size=page_size, total=total)
    return rows, meta
