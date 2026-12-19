"""Model registry, artifact verification, and per-family readiness endpoints."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.api.deps import CurrentContextDep, DBSession, RequestIdDep
from app.core.config import get_settings
from app.integrations.ai_model.registry_bridge import (
    ensure_ai_model_importable,
    get_model_registry,
)
from app.schemas.common import ApiEnvelope, ResponseMeta
from app.schemas.governance import (
    FamilyProfileStatusOut,
    ModelArtifactHealthOut,
    ModelHealthOut,
    ModelVersionOut,
    ModelVersionsOut,
)
from app.services import demo_catalog, governance

router = APIRouter(prefix="/models", tags=["Models"])


class PretrainedBaseArtifactOut(BaseModel):
    """Status of base pretrained checkpoints and ONNX exports on local disk."""

    model_name: str
    capability: str
    defect_fine_tuned: bool
    checkpoint_available: bool
    onnx_available: bool
    onnxruntime_installed: bool
    notes: str


class RegisteredManifestSummaryOut(BaseModel):
    """Summary of a versioned model manifest in MultiProductModelRegistry."""

    model_id: str
    model_version: str
    model_type: str
    artifact_format: str
    product_families: list[str]
    product_profiles: list[str] = Field(default_factory=list)
    status: str
    dataset_version: str
    calibrated_thresholds: dict[str, float] = Field(default_factory=dict)
    validation_metrics: dict[str, Any] = Field(default_factory=dict)


class ModelsOverviewOut(BaseModel):
    """Honest overview of local pretrained checkpoints, ONNX runtimes, and registered manifests."""

    device: str
    base_artifacts: list[PretrainedBaseArtifactOut]
    registered_manifests: list[RegisteredManifestSummaryOut]


class FamilyReadinessOut(BaseModel):
    """Per-product-family readiness summary."""

    family_id: str
    display_name: str
    coverage_status: str
    yolo_readiness: str
    patchcore_readiness: str
    local_image_count: int
    limitations: list[str] = Field(default_factory=list)


def _has_onnxruntime() -> bool:
    try:
        import onnxruntime  # noqa: F401

        return True
    except ImportError:
        return False


@router.get(
    "",
    response_model=ApiEnvelope[ModelsOverviewOut],
    summary="List pretrained model artifacts, ONNX runtime availability, and registered manifests",
)
def list_models(
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[ModelsOverviewOut]:
    _ = ctx
    cfg = get_settings()
    ensure_ai_model_importable(cfg)
    ai_root = cfg.AI_MODEL_ROOT.resolve()
    ort_ok = _has_onnxruntime()

    yolo_pt = (ai_root / "weights" / "pretrained" / "yolo26s.pt").is_file()
    yolo_onnx = (ai_root / "weights" / "pretrained" / "yolo26s.onnx").is_file()
    wrn_onnx = (
        ai_root / "patchcore_artifacts" / "backbones" / "wideresnet50_2_layer23.onnx"
    ).is_file()

    base_artifacts = [
        PretrainedBaseArtifactOut(
            model_name="YOLO26s",
            capability="general_object_detection",
            defect_fine_tuned=False,
            checkpoint_available=yolo_pt,
            onnx_available=yolo_onnx,
            onnxruntime_installed=ort_ok,
            notes=(
                "General 80-class COCO pretrained detector. Not fine-tuned on industrial defect "
                "classes; never relabeled as manufacturing defects."
            ),
        ),
        PretrainedBaseArtifactOut(
            model_name="PatchCore (WideResNet50-2)",
            capability="unsupervised_anomaly_detection",
            defect_fine_tuned=False,
            checkpoint_available=wrn_onnx,
            onnx_available=wrn_onnx,
            onnxruntime_installed=ort_ok,
            notes=(
                "Pretrained ImageNet WideResNet50-2 layer2+layer3 ONNX feature extractor. "
                "Requires per-product/view normal-reference memory banks."
            ),
        ),
    ]

    registry = get_model_registry(cfg)
    manifests = [
        RegisteredManifestSummaryOut(
            model_id=m.model_id,
            model_version=m.model_version,
            model_type=m.model_type,
            artifact_format=m.artifact_format,
            product_families=m.product_families,
            product_profiles=m.product_profiles,
            status=m.status,
            dataset_version=m.dataset_version,
            calibrated_thresholds=dict(m.calibrated_thresholds),
            validation_metrics=dict(m.validation_metrics),
        )
        for m in registry.list_manifests()
    ]

    return ApiEnvelope(
        data=ModelsOverviewOut(
            device=cfg.MODEL_DEVICE,
            base_artifacts=base_artifacts,
            registered_manifests=manifests,
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/readiness",
    response_model=ApiEnvelope[list[FamilyReadinessOut]],
    summary="Retrieve honest model readiness across all 6 manufacturing product families",
)
def get_model_readiness(
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[list[FamilyReadinessOut]]:
    _ = ctx
    cov = demo_catalog.list_product_family_coverages(get_settings())
    items = [
        FamilyReadinessOut(
            family_id=f.family_id,
            display_name=f.display_name,
            coverage_status=f.coverage_status,
            yolo_readiness=f.yolo_readiness,
            patchcore_readiness=f.patchcore_readiness,
            local_image_count=f.local_image_count,
            limitations=[f.limitations] if f.limitations else [],
        )
        for f in cov.families
    ]
    return ApiEnvelope(data=items, meta=ResponseMeta(request_id=request_id))


@router.get(
    "/health",
    response_model=ApiEnvelope[ModelHealthOut],
    summary="Inspect trusted local model artifact health, verification, and runtime status",
)
def get_model_health(
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[ModelHealthOut]:
    _ = ctx
    health = governance.inspect_model_health(get_settings())
    return ApiEnvelope(
        data=ModelHealthOut(
            overall_status=health["overall_status"],
            device=health["device"],
            onnxruntime_installed=health["onnxruntime_installed"],
            yolo_defect_ready=health["yolo_defect_ready"],
            patchcore_ready=health["patchcore_ready"],
            approved_yolo_models=health["approved_yolo_models"],
            approved_patchcore_models=health["approved_patchcore_models"],
            registry_error=health["registry_error"],
            artifacts=[ModelArtifactHealthOut(**item) for item in health["artifacts"]],
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/versions",
    response_model=ApiEnvelope[ModelVersionsOut],
    summary="List registered model manifest versions with live checksum verification",
)
def list_model_versions(
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
    model_id: Annotated[str | None, Query(max_length=120)] = None,
    model_type: Annotated[
        str | None, Query(pattern="^(yolo_known_defect|patchcore_anomaly)$")
    ] = None,
    status_filter: Annotated[
        str | None,
        Query(alias="status", pattern="^(draft|validated|approved|rolled_back|deprecated)$"),
    ] = None,
) -> ApiEnvelope[ModelVersionsOut]:
    _ = ctx
    versions, error = governance.inspect_registered_versions(
        get_settings(),
        model_id=model_id.strip() if model_id else None,
        model_type=model_type,
        status=status_filter,
    )
    return ApiEnvelope(
        data=ModelVersionsOut(
            model_id=model_id.strip() if model_id else None,
            registry_error=error,
            versions=[ModelVersionOut(**item) for item in versions],
        ),
        meta=ResponseMeta(request_id=request_id),
    )


@router.get(
    "/profiles/status",
    response_model=ApiEnvelope[list[FamilyProfileStatusOut]],
    summary="Retrieve per-product-family profile and model readiness status",
)
def list_profile_statuses(
    db: DBSession,
    ctx: CurrentContextDep,
    request_id: RequestIdDep,
) -> ApiEnvelope[list[FamilyProfileStatusOut]]:
    profiles = governance.inspect_model_profiles(
        db,
        get_settings(),
        factory_id=ctx.factory_id,
    )
    return ApiEnvelope(
        data=[FamilyProfileStatusOut(**item) for item in profiles],
        meta=ResponseMeta(request_id=request_id),
    )
