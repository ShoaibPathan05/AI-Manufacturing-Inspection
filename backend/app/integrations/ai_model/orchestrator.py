"""Orchestrator running YOLO known-defect and PatchCore anomaly adapters independently."""

from __future__ import annotations

import inspect
import logging
import uuid
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeoutError
from typing import Any

from app.core.config import Settings, get_settings
from app.integrations.ai_model.anomaly import FileSystemPatchCoreAdapter
from app.integrations.ai_model.contracts import (
    AnomalyDetector,
    CombinedInferenceResult,
    KnownDefectDetector,
    KnownDefectRunResult,
    OverallInferenceStatus,
    PreprocessedImage,
    ProductInferenceContext,
    UnknownAnomalyRunResult,
)
from app.integrations.ai_model.known_defects import FileSystemYOLOAdapter
from app.models.enums import ReferenceProfileStatus

logger = logging.getLogger(__name__)


def _derive_overall_status(known_status: str, anomaly_status: str) -> OverallInferenceStatus:
    statuses = {known_status, anomaly_status}
    if statuses == {"success"}:
        return "success"
    if "success" in statuses:
        return "partial"
    if "failed" in statuses:
        return "failed"
    return "unavailable"


def build_model_summary_dict(
    *,
    known_result: KnownDefectRunResult,
    anomaly_result: UnknownAnomalyRunResult,
    overall_status: OverallInferenceStatus,
    combined_warnings: list[str],
) -> dict[str, Any]:
    """Build OQ-08 compliant model_summary dictionary keeping both models separately traceable."""
    return {
        "model_name": "YOLO + PatchCore",
        "model_version": f"yolo:{known_result.model_version} | patchcore:{anomaly_result.model_version}",
        "inference_status": overall_status,
        "warnings": list(combined_warnings),
        "models": {
            "known_defect": {
                "model_name": known_result.model_name,
                "model_version": None
                if known_result.model_version == "unavailable"
                else known_result.model_version,
                "inference_status": known_result.inference_status,
                "duration_ms": known_result.duration_ms,
                "warnings": list(known_result.warnings),
            },
            "unknown_anomaly": {
                "model_name": anomaly_result.model_name,
                "model_version": None
                if anomaly_result.model_version == "unavailable"
                else anomaly_result.model_version,
                "inference_status": anomaly_result.inference_status,
                "duration_ms": anomaly_result.duration_ms,
                "warnings": list(anomaly_result.warnings),
            },
        },
    }


class InferenceOrchestrator:
    """Coordinate YOLO and PatchCore adapters with timeout and failure isolation."""

    def __init__(
        self,
        *,
        known_detector: KnownDefectDetector | None = None,
        anomaly_detector: AnomalyDetector | None = None,
        timeout_seconds: float = 30.0,
    ) -> None:
        self._known_detector = known_detector or FileSystemYOLOAdapter()
        self._anomaly_detector = anomaly_detector or FileSystemPatchCoreAdapter()
        self._timeout_seconds = timeout_seconds

    def run(
        self,
        image: PreprocessedImage,
        *,
        product_id: uuid.UUID,
        reference_profile_status: ReferenceProfileStatus,
        product_context: ProductInferenceContext | None = None,
        settings: Settings | None = None,
        confidence_threshold: float | None = None,
        anomaly_threshold: float | None = None,
    ) -> CombinedInferenceResult:
        """Run both configured adapters without crashing if one fails or times out."""
        cfg = settings or get_settings()
        conf_thresh = (
            confidence_threshold
            if confidence_threshold is not None
            else cfg.YOLO_DEFAULT_CONFIDENCE_THRESHOLD
        )
        anom_thresh = (
            anomaly_threshold
            if anomaly_threshold is not None
            else cfg.PATCHCORE_ANOMALY_THRESHOLD
        )

        known_result: KnownDefectRunResult
        anomaly_result: UnknownAnomalyRunResult

        known_kwargs: dict[str, Any] = {
            "product_id": product_id,
            "confidence_threshold": conf_thresh,
        }
        if "product_context" in inspect.signature(self._known_detector.predict).parameters:
            known_kwargs["product_context"] = product_context

        anomaly_kwargs: dict[str, Any] = {
            "product_id": product_id,
            "reference_profile_status": reference_profile_status,
            "anomaly_threshold": anom_thresh,
        }
        if "product_context" in inspect.signature(self._anomaly_detector.predict).parameters:
            anomaly_kwargs["product_context"] = product_context

        with ThreadPoolExecutor(max_workers=2) as pool:
            known_future = pool.submit(
                self._known_detector.predict,
                image,
                **known_kwargs,
            )
            anomaly_future = pool.submit(
                self._anomaly_detector.predict,
                image,
                **anomaly_kwargs,
            )

            try:
                known_result = known_future.result(timeout=self._timeout_seconds)
            except FutureTimeoutError:
                known_result = KnownDefectRunResult(
                    model_name="YOLOv8",
                    model_version="unavailable",
                    inference_status="failed",
                    detections=[],
                    duration_ms=round(self._timeout_seconds * 1000.0, 2),
                    warnings=["Known-defect YOLO inference timed out."],
                )
            except Exception as exc:
                logger.error("Known-defect adapter raised unexpected error: %s", exc.__class__.__name__)
                known_result = KnownDefectRunResult(
                    model_name="YOLOv8",
                    model_version="unavailable",
                    inference_status="failed",
                    detections=[],
                    warnings=[f"Known-defect inference failed ({exc.__class__.__name__})."],
                )

            try:
                anomaly_result = anomaly_future.result(timeout=self._timeout_seconds)
            except FutureTimeoutError:
                anomaly_result = UnknownAnomalyRunResult(
                    model_name="PatchCore",
                    model_version="unavailable",
                    inference_status="failed",
                    anomalies=[],
                    duration_ms=round(self._timeout_seconds * 1000.0, 2),
                    warnings=["Unknown-anomaly PatchCore inference timed out."],
                )
            except Exception as exc:
                logger.error("Anomaly adapter raised unexpected error: %s", exc.__class__.__name__)
                anomaly_result = UnknownAnomalyRunResult(
                    model_name="PatchCore",
                    model_version="unavailable",
                    inference_status="failed",
                    anomalies=[],
                    warnings=[f"Unknown-anomaly inference failed ({exc.__class__.__name__})."],
                )

        overall_status = _derive_overall_status(
            known_result.inference_status, anomaly_result.inference_status
        )
        deduped_warnings: list[str] = []
        for msg in (*known_result.warnings, *anomaly_result.warnings):
            if msg and msg not in deduped_warnings:
                deduped_warnings.append(msg)

        summary = build_model_summary_dict(
            known_result=known_result,
            anomaly_result=anomaly_result,
            overall_status=overall_status,
            combined_warnings=deduped_warnings,
        )
        return CombinedInferenceResult(
            known_result=known_result,
            anomaly_result=anomaly_result,
            overall_status=overall_status,
            combined_warnings=deduped_warnings,
            model_summary=summary,
        )


_orchestrator_override: InferenceOrchestrator | None = None


def get_inference_orchestrator() -> InferenceOrchestrator:
    """Return active InferenceOrchestrator (test-injectable without fake defaults)."""
    if _orchestrator_override is not None:
        return _orchestrator_override
    return InferenceOrchestrator()


def set_inference_orchestrator(orchestrator: InferenceOrchestrator | None) -> None:
    """Override active orchestrator (intended for controlled testing/DI)."""
    global _orchestrator_override
    _orchestrator_override = orchestrator


def reset_inference_orchestrator() -> None:
    """Restore default filesystem-honest InferenceOrchestrator."""
    global _orchestrator_override
    _orchestrator_override = None
