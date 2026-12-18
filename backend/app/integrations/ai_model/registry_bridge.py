"""Safe bridge importing multi-product profile & manifest registry utilities from ai-model/."""

from __future__ import annotations

import sys
import uuid
from pathlib import Path
from typing import Any

from app.core.config import Settings, get_settings
from app.integrations.ai_model.contracts import ProductInferenceContext


def ensure_ai_model_importable(settings: Settings | None = None) -> Path:
    """Ensure ai-model/src is on sys.path cleanly without requiring global pip install."""
    cfg = settings or get_settings()
    src_dir = (cfg.AI_MODEL_ROOT / "src").resolve()
    src_str = str(src_dir)
    if src_dir.is_dir() and src_str not in sys.path:
        sys.path.insert(0, src_str)
    return src_dir


def resolve_ai_product_context(
    *,
    product_id: uuid.UUID,
    product_context: ProductInferenceContext | None = None,
    settings: Settings | None = None,
):
    """Resolve ProductProfileContext using ai_model.product_profiles rules."""
    ensure_ai_model_importable(settings)
    from ai_model.product_profiles import resolve_product_profile_context

    if product_context is None:
        return resolve_product_profile_context(product_id=str(product_id))
    return resolve_product_profile_context(
        product_id=str(product_context.product_id),
        product_code=product_context.product_code,
        category=product_context.category,
        inspection_criteria=product_context.inspection_criteria,
        camera_id=str(product_context.camera_id) if product_context.camera_id else None,
    )


def get_model_registry(settings: Settings | None = None):
    """Instantiate MultiProductModelRegistry anchored at cfg.AI_MODEL_ROOT / 'manifests'."""
    cfg = settings or get_settings()
    ensure_ai_model_importable(cfg)
    from ai_model.registry import MultiProductModelRegistry

    return MultiProductModelRegistry(manifests_dir=cfg.AI_MODEL_ROOT / "manifests")
