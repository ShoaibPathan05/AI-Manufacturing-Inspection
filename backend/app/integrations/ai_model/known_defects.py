"""YOLO known-defect adapter supporting multi-product manifests, ONNX Runtime, and Ultralytics."""

from __future__ import annotations

import logging
import time
import uuid
from pathlib import Path

from app.core.config import Settings, get_settings
from app.integrations.ai_model.contracts import (
    KnownDefectCandidate,
    KnownDefectRunResult,
    NormalizedBBox,
    PreprocessedImage,
    ProductInferenceContext,
)
from app.integrations.ai_model.registry_bridge import (
    ensure_ai_model_importable,
    get_model_registry,
    resolve_ai_product_context,
)

logger = logging.getLogger(__name__)


class FileSystemYOLOAdapter:
    """Adapter resolving multi-product manifests and running verified YOLO artifacts honestly."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings

    def predict(
        self,
        image: PreprocessedImage,
        *,
        product_id: uuid.UUID,
        confidence_threshold: float,
        product_context: ProductInferenceContext | None = None,
    ) -> KnownDefectRunResult:
        started = time.perf_counter()
        cfg = self._settings or get_settings()
        ensure_ai_model_importable(cfg)

        profile_ctx = resolve_ai_product_context(
            product_id=product_id,
            product_context=product_context,
            settings=cfg,
        )
        registry = get_model_registry(cfg)
        all_manifests = registry.list_manifests()

        params: dict[str, object] = {
            "confidence_threshold": confidence_threshold,
            "device": cfg.MODEL_DEVICE,
            "product_id": str(product_id),
            "product_family": profile_ctx.product_family,
            "product_profile": profile_ctx.product_profile,
            "camera_view": profile_ctx.camera_view,
        }

        selected_artifact: Path | None = None
        selected_version = "unavailable"
        selected_format: str | None = None
        reported_model_name = "YOLOv8"
        class_mapping: dict[int | str, str] = {}
        iou_threshold = 0.50

        if all_manifests:
            resolution = registry.resolve_model(
                model_type="yolo_known_defect",
                product_context=profile_ctx,
                verify_checksum=True,
                require_approved=True,
            )
            if not resolution.resolved or resolution.manifest is None or resolution.resolved_artifact_path is None:
                elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
                params["resolution_reason"] = resolution.reason
                return KnownDefectRunResult(
                    model_name="YOLOv8",
                    model_version="unavailable",
                    inference_status="unavailable",
                    detections=[],
                    duration_ms=elapsed_ms,
                    parameters=params,
                    warnings=resolution.warnings
                    or [
                        "No compatible approved YOLO manifest resolved for this product profile; "
                        "known-defect inference unavailable."
                    ],
                )
            manifest = resolution.manifest
            selected_artifact = resolution.resolved_artifact_path
            selected_version = manifest.model_version
            selected_format = manifest.artifact_format
            if "yolo26" in f"{manifest.model_id} {manifest.framework_version} {manifest.artifact_path}".lower():
                reported_model_name = "YOLO26s"
            class_mapping = manifest.defect_class_mapping
            confidence_threshold = float(
                manifest.calibrated_thresholds.get("confidence_threshold", confidence_threshold)
            )
            iou_threshold = float(manifest.calibrated_thresholds.get("iou_threshold", 0.50))
            params["model_id"] = manifest.model_id
            params["artifact_checksum"] = manifest.artifact_checksum
            params["dataset_version"] = manifest.dataset_version
            params["confidence_threshold"] = confidence_threshold
        else:
            model_path = cfg.YOLO_MODEL_PATH
            if model_path is None or not model_path.is_file():
                elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
                return KnownDefectRunResult(
                    model_name="YOLOv8",
                    model_version="unavailable",
                    inference_status="unavailable",
                    detections=[],
                    duration_ms=elapsed_ms,
                    parameters=params,
                    warnings=[
                        "Known-defect YOLO weights are not configured or missing on disk; "
                        "known-defect inference unavailable."
                    ],
                )
            selected_artifact = model_path
            selected_version = model_path.stem
            selected_format = "onnx" if model_path.suffix.lower() == ".onnx" else "ultralytics_pt"
            if "yolo26" in model_path.as_posix().lower():
                reported_model_name = "YOLO26s"

        from ai_model.yolo.onnx_runner import (
            YoloBoxDetection,
            get_cached_yolo_detector,
            render_yolo_annotated_jpeg,
        )

        # Path A: ONNX Runtime execution (available in lightweight Python backend environment)
        if selected_format == "onnx":
            try:
                detector = get_cached_yolo_detector(
                    str(selected_artifact),
                    class_mapping_items=tuple(sorted((int(k), str(v)) for k, v in class_mapping.items()))
                    if class_mapping
                    else None,
                    iou_threshold=iou_threshold,
                )
                out = detector.predict(
                    image.rgb_array,
                    confidence_threshold=confidence_threshold,
                )
                annotated_bytes = (
                    render_yolo_annotated_jpeg(image.rgb_array, out.detections)
                    if out.detections
                    else None
                )
                candidates = [
                    KnownDefectCandidate(
                        defect_type=det.defect_type,
                        confidence=det.confidence,
                        bbox=NormalizedBBox(x=det.x, y=det.y, width=det.width, height=det.height),
                        evidence_image_bytes=annotated_bytes if idx == 0 else None,
                        evidence_content_type="image/jpeg",
                    )
                    for idx, det in enumerate(out.detections)
                ]
                elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
                return KnownDefectRunResult(
                    model_name=reported_model_name,
                    model_version=selected_version,
                    inference_status="success",
                    detections=candidates,
                    duration_ms=elapsed_ms,
                    parameters=params,
                    warnings=[],
                )
            except Exception as exc:
                logger.error("ONNX YOLO inference failed cleanly: %s", exc.__class__.__name__)
                elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
                return KnownDefectRunResult(
                    model_name=reported_model_name,
                    model_version=selected_version,
                    inference_status="failed",
                    detections=[],
                    duration_ms=elapsed_ms,
                    parameters=params,
                    warnings=[f"ONNX YOLO inference failed ({exc.__class__.__name__})."],
                )

        # Path B: Ultralytics PyTorch weights (.pt)
        try:
            from ultralytics import YOLO  # type: ignore[import-not-found]
        except ImportError:
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return KnownDefectRunResult(
                model_name=reported_model_name,
                model_version="unavailable",
                inference_status="unavailable",
                detections=[],
                duration_ms=elapsed_ms,
                parameters=params,
                warnings=[
                    "YOLO runtime package ('ultralytics') is not installed in backend environment; "
                    "known-defect inference unavailable (export weights to .onnx or install ultralytics)."
                ],
            )

        try:
            # Ultralytics treats raw numpy arrays as BGR; wrap RGB in PIL so channel order stays RGB.
            from PIL import Image as PILImage

            source_image = PILImage.fromarray(image.rgb_array, mode="RGB")
            model = YOLO(str(selected_artifact))
            results = model.predict(
                source=source_image,
                conf=confidence_threshold,
                device=cfg.MODEL_DEVICE,
                verbose=False,
            )
            yolo_boxes: list[YoloBoxDetection] = []
            names = getattr(model, "names", {}) or class_mapping
            if results:
                boxes = getattr(results[0], "boxes", None)
                if boxes is not None and len(boxes) > 0:
                    for coords, conf, cls_idx in zip(
                        boxes.xyxyn.tolist(), boxes.conf.tolist(), boxes.cls.tolist()
                    ):
                        x1, y1, x2, y2 = [max(0.0, min(1.0, float(v))) for v in coords]
                        w, h = x2 - x1, y2 - y1
                        if w <= 0.0 or h <= 0.0:
                            continue
                        cid = int(cls_idx)
                        label = str(
                            names.get(cid, class_mapping.get(str(cid), f"class_{cid}"))
                        )
                        yolo_boxes.append(
                            YoloBoxDetection(
                                class_id=cid,
                                defect_type=label,
                                confidence=max(0.0, min(1.0, float(conf))),
                                x=x1,
                                y=y1,
                                width=w,
                                height=h,
                            )
                        )
            annotated_bytes = (
                render_yolo_annotated_jpeg(image.rgb_array, yolo_boxes) if yolo_boxes else None
            )
            candidates = [
                KnownDefectCandidate(
                    defect_type=det.defect_type,
                    confidence=det.confidence,
                    bbox=NormalizedBBox(x=det.x, y=det.y, width=det.width, height=det.height),
                    evidence_image_bytes=annotated_bytes if idx == 0 else None,
                    evidence_content_type="image/jpeg",
                )
                for idx, det in enumerate(yolo_boxes)
            ]
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return KnownDefectRunResult(
                model_name=reported_model_name,
                model_version=selected_version,
                inference_status="success",
                detections=candidates,
                duration_ms=elapsed_ms,
                parameters=params,
                warnings=[],
            )
        except Exception as exc:
            logger.error("YOLO inference failed cleanly: %s", exc.__class__.__name__)
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            return KnownDefectRunResult(
                model_name=reported_model_name,
                model_version=selected_version,
                inference_status="failed",
                detections=[],
                duration_ms=elapsed_ms,
                parameters=params,
                warnings=[f"Known-defect inference execution failed ({exc.__class__.__name__})."],
            )
