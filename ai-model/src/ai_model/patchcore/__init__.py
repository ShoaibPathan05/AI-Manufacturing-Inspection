"""Product-specific PatchCore training, ONNX/NPZ runtime inference, calibration, and evaluation."""

from ai_model.patchcore.backbone_onnx import (
    WideResNetOnnxFeatureExtractor,
    export_wideresnet50_2_patchcore_onnx,
)
from ai_model.patchcore.evaluator import (
    PatchCoreEvalSample,
    PatchCoreEvaluationReport,
    ThresholdCalibrationResult,
    calibrate_threshold_from_validation,
    compute_pro_score,
    evaluate_patchcore_predictions,
)
from ai_model.patchcore.memory_bank import (
    AnomalibOnnxRuntime,
    PatchCoreMemoryBankRuntime,
    PatchCorePrediction,
    build_coreset_memory_bank_from_good_images,
    calibrate_and_evaluate_patchcore_bank,
    extract_multiscale_patch_features,
    greedy_coreset_subsample,
    render_anomaly_heatmap_png,
    train_anomalib_patchcore,
)

__all__ = [
    "AnomalibOnnxRuntime",
    "PatchCoreEvalSample",
    "PatchCoreEvaluationReport",
    "PatchCoreMemoryBankRuntime",
    "PatchCorePrediction",
    "ThresholdCalibrationResult",
    "WideResNetOnnxFeatureExtractor",
    "build_coreset_memory_bank_from_good_images",
    "calibrate_and_evaluate_patchcore_bank",
    "calibrate_threshold_from_validation",
    "compute_pro_score",
    "evaluate_patchcore_predictions",
    "export_wideresnet50_2_patchcore_onnx",
    "extract_multiscale_patch_features",
    "greedy_coreset_subsample",
    "render_anomaly_heatmap_png",
    "train_anomalib_patchcore",
]
