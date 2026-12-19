"""Anomalib / PatchCore unknown-anomaly adapter with strict per-product & view isolation."""

from __future__ import annotations

import logging
import time
import uuid

from app.core.config import Settings, get_settings
from app.integrations.ai_model.contracts import (
    NormalizedBBox,
    PreprocessedImage,
    ProductInferenceContext,
    UnknownAnomalyCandidate,
    UnknownAnomalyRunResult,
)
from app.integrations.ai_model.registry_bridge import (
    ensure_ai_model_importable,
    get_model_registry,
    resolve_ai_product_context,
)
from app.models.enums import ReferenceProfileStatus

logger = logging.getLogger(__name__)


class FileSystemPatchCoreAdapter:
    """Adapter resolving strict product/view PatchCore artifacts without ever cross-contaminating."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings

    def predict(
        self,
        image: PreprocessedImage,
        *,
        product_id: uuid.UUID,
        reference_profile_status: ReferenceProfileStatus,
        anomaly_threshold: float,
        product_context: ProductInferenceContext | None = None,
    ) -> UnknownAnomalyRunResult:
        started = time.perf_counter()
        cfg = self._settings or get_settings()
        ensure_ai_model_importable(cfg)

        profile_ctx = resolve_ai_product_context(
            product_id=product_id,
            product_context=product_context,
            settings=cfg,
        )
        params: dict[str, object] = {
            "anomaly_threshold": anomaly_threshold,
            "device": cfg.MODEL_DEVICE,
            "product_id": str(product_id),
            "product_family": profile_ctx.product_family,
            "product_profile": profile_ctx.product_profile,
            "camera_view": profile_ctx.camera_view,
            "reference_profile_status": reference_profile_status.value,
        }

        if reference_profile_status != ReferenceProfileStatus.READY:
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return UnknownAnomalyRunResult(
                model_name="PatchCore",
                model_version="unavailable",
                inference_status="unavailable",
                anomalies=[],
                duration_ms=elapsed_ms,
                parameters=params,
                warnings=[
                    f"Product reference profile is '{reference_profile_status.value}'; "
                    "unknown-anomaly PatchCore inference unavailable."
                ],
            )

        registry = get_model_registry(cfg)
        all_manifests = registry.list_manifests()
        resolution = registry.resolve_model(
            model_type="patchcore_anomaly",
            product_context=profile_ctx,
            verify_checksum=True,
            require_approved=True,
        )

        if resolution.resolved and resolution.manifest is not None and resolution.resolved_artifact_path is not None:
            manifest = resolution.manifest
            artifact_path = resolution.resolved_artifact_path
            threshold = float(
                manifest.calibrated_thresholds.get("anomaly_threshold", anomaly_threshold)
            )
            params["model_id"] = manifest.model_id
            params["artifact_checksum"] = manifest.artifact_checksum
            params["dataset_version"] = manifest.dataset_version
            params["anomaly_threshold"] = threshold

            try:
                from ai_model.patchcore.memory_bank import (
                    AnomalibOnnxRuntime,
                    PatchCoreMemoryBankRuntime,
                )

                if manifest.artifact_format == "patchcore_npz":
                    from ai_model.patchcore.memory_bank import get_cached_patchcore_runtime

                    pred = get_cached_patchcore_runtime(
                        str(artifact_path),
                        ai_model_root=str(cfg.AI_MODEL_ROOT),
                    ).predict(
                        image.rgb_array,
                        anomaly_threshold=threshold,
                    )
                elif manifest.artifact_format == "anomalib_onnx":
                    pred = AnomalibOnnxRuntime(
                        artifact_path,
                        input_size=(
                            manifest.input_dimensions.width,
                            manifest.input_dimensions.height,
                        ),
                        score_min=float(manifest.calibrated_thresholds.get("score_min", 0.0)),
                        score_max=float(manifest.calibrated_thresholds.get("score_max", 1.0)),
                    ).predict(image.rgb_array, anomaly_threshold=threshold)
                else:
                    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
                    return UnknownAnomalyRunResult(
                        model_name="PatchCore",
                        model_version="unavailable",
                        inference_status="unavailable",
                        anomalies=[],
                        duration_ms=elapsed_ms,
                        parameters=params,
                        warnings=[
                            f"Unsupported PatchCore artifact format '{manifest.artifact_format}' "
                            "for local backend runtime; export to ONNX or NPZ coreset."
                        ],
                    )

                anomalies: list[UnknownAnomalyCandidate] = []
                if pred.is_anomalous:
                    bbox = (
                        NormalizedBBox(
                            x=pred.bbox_xywh_norm[0],
                            y=pred.bbox_xywh_norm[1],
                            width=pred.bbox_xywh_norm[2],
                            height=pred.bbox_xywh_norm[3],
                        )
                        if pred.bbox_xywh_norm is not None
                        else None
                    )
                    anomalies.append(
                        UnknownAnomalyCandidate(
                            anomaly_score=pred.anomaly_score,
                            bbox=bbox,
                            mask_pixel_count=pred.mask_pixel_count,
                            heatmap_bytes=pred.heatmap_png_bytes,
                            heatmap_content_type="image/png",
                            defect_type="Unknown anomaly",
                        )
                    )

                elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
                params["observed_image_anomaly_score"] = pred.anomaly_score
                params["status_label"] = "Anomaly Detected" if pred.is_anomalous else "Normal"
                return UnknownAnomalyRunResult(
                    model_name="PatchCore",
                    model_version=manifest.model_version,
                    inference_status="success",
                    anomalies=anomalies,
                    duration_ms=elapsed_ms,
                    parameters=params,
                    warnings=[],
                    evidence_heatmap_bytes=pred.heatmap_png_bytes,
                )
            except Exception as exc:
                logger.error("PatchCore execution failed cleanly: %s", exc.__class__.__name__)
                elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
                return UnknownAnomalyRunResult(
                    model_name="PatchCore",
                    model_version=manifest.model_version,
                    inference_status="failed",
                    anomalies=[],
                    duration_ms=elapsed_ms,
                    parameters=params,
                    warnings=[f"Unknown-anomaly execution failed ({exc.__class__.__name__})."],
                )

        if all_manifests:
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            params["resolution_reason"] = resolution.reason
            return UnknownAnomalyRunResult(
                model_name="PatchCore",
                model_version="unavailable",
                inference_status="unavailable",
                anomalies=[],
                duration_ms=elapsed_ms,
                parameters=params,
                warnings=resolution.warnings,
            )

        artifacts_root = cfg.PATCHCORE_ARTIFACTS_DIR
        product_dir = artifacts_root / str(product_id) if artifacts_root else None
        if (
            artifacts_root is None
            or not artifacts_root.is_dir()
            or product_dir is None
            or not product_dir.exists()
        ):
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return UnknownAnomalyRunResult(
                model_name="PatchCore",
                model_version="unavailable",
                inference_status="unavailable",
                anomalies=[],
                duration_ms=elapsed_ms,
                parameters=params,
                warnings=[
                    "PatchCore product memory-bank artifact is not configured on disk; "
                    "unknown-anomaly inference unavailable."
                ],
            )

        elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
        return UnknownAnomalyRunResult(
            model_name="PatchCore",
            model_version="unavailable",
            inference_status="unavailable",
            anomalies=[],
            duration_ms=elapsed_ms,
            parameters=params,
            warnings=[
                "PatchCore runtime manifest is not registered for this product memory bank; "
                "unknown-anomaly inference unavailable."
            ],
        )
