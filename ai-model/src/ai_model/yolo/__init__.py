"""YOLO training, ONNX inference, hardware preflight, and evaluation utilities."""

from ai_model.yolo.evaluator import GroundTruthBox, ImageEvalSample, YoloEvaluationReport, evaluate_yolo_predictions
from ai_model.yolo.hardware import HardwarePreflightReport, inspect_training_environment
from ai_model.yolo.onnx_runner import OnnxYoloDetector, YoloBoxDetection, YoloOnnxOutput, letterbox_rgb, render_yolo_annotated_jpeg
from ai_model.yolo.trainer import (
    evaluate_and_approve_yolo_onnx,
    render_cloud_gpu_training_instructions,
    train_yolo_model,
)

__all__ = [
    "GroundTruthBox",
    "HardwarePreflightReport",
    "ImageEvalSample",
    "OnnxYoloDetector",
    "YoloBoxDetection",
    "YoloEvaluationReport",
    "YoloOnnxOutput",
    "evaluate_and_approve_yolo_onnx",
    "evaluate_yolo_predictions",
    "inspect_training_environment",
    "letterbox_rgb",
    "render_cloud_gpu_training_instructions",
    "render_yolo_annotated_jpeg",
    "train_yolo_model",
]
