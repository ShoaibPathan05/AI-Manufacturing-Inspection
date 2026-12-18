"""Modular AI/ML integration layer isolating YOLO and PatchCore from API/DB layers."""

from app.integrations.ai_model.anomaly import FileSystemPatchCoreAdapter
from app.integrations.ai_model.contracts import (
    AnomalyDetector,
    CombinedInferenceResult,
    KnownDefectCandidate,
    KnownDefectDetector,
    KnownDefectRunResult,
    NormalizedBBox,
    PreprocessedImage,
    UnknownAnomalyCandidate,
    UnknownAnomalyRunResult,
)
from app.integrations.ai_model.known_defects import FileSystemYOLOAdapter
from app.integrations.ai_model.orchestrator import (
    InferenceOrchestrator,
    get_inference_orchestrator,
    reset_inference_orchestrator,
    set_inference_orchestrator,
)

__all__ = [
    "AnomalyDetector",
    "CombinedInferenceResult",
    "FileSystemPatchCoreAdapter",
    "FileSystemYOLOAdapter",
    "InferenceOrchestrator",
    "KnownDefectCandidate",
    "KnownDefectDetector",
    "KnownDefectRunResult",
    "NormalizedBBox",
    "PreprocessedImage",
    "UnknownAnomalyCandidate",
    "UnknownAnomalyRunResult",
    "get_inference_orchestrator",
    "reset_inference_orchestrator",
    "set_inference_orchestrator",
]
