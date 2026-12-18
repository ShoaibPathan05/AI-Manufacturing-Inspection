"""Versioned API v1 router registering all domain endpoints."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.endpoints import (
    admin,
    analytics,
    auth,
    batches,
    dashboard,
    datasets,
    demo,
    inspections,
    models,
    products,
    reports,
    reviews,
    root_cause,
    settings,
    storage,
    videos,
)

api_v1_router = APIRouter()
api_v1_router.include_router(auth.router)
api_v1_router.include_router(admin.router)
api_v1_router.include_router(models.router)
api_v1_router.include_router(datasets.router)
api_v1_router.include_router(storage.router)
api_v1_router.include_router(videos.router)
api_v1_router.include_router(demo.router)
api_v1_router.include_router(dashboard.router)
api_v1_router.include_router(products.router)
api_v1_router.include_router(batches.router)
api_v1_router.include_router(inspections.router)
api_v1_router.include_router(reviews.router)
api_v1_router.include_router(reviews.feedback_router)
api_v1_router.include_router(root_cause.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(reports.router)
api_v1_router.include_router(settings.router)
