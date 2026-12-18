"""Structured JSON logging with request_id context and secret redaction."""

from __future__ import annotations

import contextvars
import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

request_id_ctx: contextvars.ContextVar[str | None] = contextvars.ContextVar("request_id", default=None)

_SECRET_URL_RE = re.compile(r"(postgres(?:ql)?(?:\+\w+)?://[^:\s]+:)([^@\s]+)(@)")
_BEARER_RE = re.compile(r"(Bearer\s+)([A-Za-z0-9\-._~+/]+=*)", re.IGNORECASE)
_KV_SECRET_RE = re.compile(
    r"(?i)\b(service_role_key|api_key|secret_key|access_token|password)\s*[:=]\s*([^\s,;]+)"
)


def redact_sensitive(text: str) -> str:
    """Mask database passwords, API keys, and Bearer tokens from log messages."""
    redacted = _SECRET_URL_RE.sub(r"\1***\3", text)
    redacted = _BEARER_RE.sub(r"\1***", redacted)
    redacted = _KV_SECRET_RE.sub(r"\1=***", redacted)
    return redacted


class StructuredJsonFormatter(logging.Formatter):
    """Format log records as single-line JSON without exposing secrets."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_sensitive(record.getMessage()),
        }
        req_id = getattr(record, "request_id", None) or request_id_ctx.get()
        if req_id:
            payload["request_id"] = req_id

        inspection_id = getattr(record, "inspection_id", None)
        if inspection_id:
            payload["inspection_id"] = str(inspection_id)

        if record.exc_info and record.exc_info[0] is not None:
            payload["exception_type"] = record.exc_info[0].__name__

        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> logging.Logger:
    """Configure root and uvicorn loggers to emit structured JSON."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    handler = logging.StreamHandler()
    handler.setFormatter(StructuredJsonFormatter())

    root_logger = logging.getLogger()
    root_logger.handlers.clear()
    root_logger.setLevel(numeric_level)
    root_logger.addHandler(handler)

    for uvicorn_logger_name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        uv_logger = logging.getLogger(uvicorn_logger_name)
        uv_logger.handlers.clear()
        uv_logger.addHandler(handler)
        uv_logger.setLevel(numeric_level)
        uv_logger.propagate = False

    return logging.getLogger("backend")
