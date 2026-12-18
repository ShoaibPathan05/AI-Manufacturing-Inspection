"""FastAPI application entrypoint for the Manufacturing Quality Inspection Backend."""

from __future__ import annotations

import logging
import re
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.deps import RequestIdDep
from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging, request_id_ctx
from app.core.security import reset_rate_limiter, reset_token_revocation_store
from app.db.session import check_database_connectivity, reset_engine
from app.integrations.ai_model import reset_inference_orchestrator
from app.schemas.common import (
    ApiEnvelope,
    DatabaseHealth,
    HealthData,
    ModelReadiness,
    ResponseMeta,
)
from app.services import governance
from app.services.storage import reset_storage_backend

logger = logging.getLogger(__name__)
_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")


def _check_model_readiness(settings: Settings) -> ModelReadiness:
    """Report strict readiness from approved, checksum-verified artifacts only."""
    readiness = governance.health_readiness(settings)
    return ModelReadiness(
        status=readiness["status"],
        yolo=readiness["yolo"],
        patchcore=readiness["patchcore"],
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    """Application factory creating the configured FastAPI instance."""
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.LOG_LEVEL)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        logger.info(
            "Starting %s v%s (env=%s)",
            resolved_settings.APP_NAME,
            resolved_settings.APP_VERSION,
            resolved_settings.APP_ENV,
        )
        yield
        reset_inference_orchestrator()
        reset_storage_backend()
        reset_rate_limiter()
        reset_token_revocation_store()
        reset_engine()
        logger.info("Backend shutdown complete")

    app = FastAPI(
        title=resolved_settings.APP_NAME,
        version=resolved_settings.APP_VERSION,
        openapi_url="/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )

    @app.middleware("http")
    async def request_id_middleware(request: Request, call_next) -> Response:
        incoming_id = request.headers.get("X-Request-ID", "").strip()
        if incoming_id and _SAFE_REQUEST_ID_RE.match(incoming_id):
            req_id = incoming_id
        else:
            req_id = f"req-{uuid.uuid4().hex[:12]}"
        request.state.request_id = req_id
        token = request_id_ctx.set(req_id)
        try:
            response = await call_next(request)
        finally:
            request_id_ctx.reset(token)
        response.headers["X-Request-ID"] = req_id
        return response

    register_exception_handlers(app)

    @app.get(
        "/health",
        response_model=ApiEnvelope[HealthData],
        tags=["System"],
        summary="Service and database readiness probe",
    )
    def health_check(request_id: RequestIdDep) -> ApiEnvelope[HealthData]:
        db_ok, db_error = check_database_connectivity()
        db_health = DatabaseHealth(
            status="connected" if db_ok else "unavailable",
            detail=None if db_ok else (db_error or "Database unreachable"),
        )
        overall_status = "ok" if db_ok else "degraded"
        return ApiEnvelope(
            data=HealthData(
                status=overall_status,
                service=resolved_settings.APP_NAME,
                version=resolved_settings.APP_VERSION,
                environment=resolved_settings.APP_ENV,
                api_v1_prefix=resolved_settings.API_V1_PREFIX,
                database=db_health,
                models=_check_model_readiness(resolved_settings),
            ),
            meta=ResponseMeta(request_id=request_id),
        )

    app.include_router(api_v1_router, prefix=resolved_settings.API_V1_PREFIX)
    return app


app = create_app()
