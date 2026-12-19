"""Reproducible ONNX Runtime YOLO detector and visual evidence annotator."""

from __future__ import annotations

import ast
import io
import time
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image


@dataclass(frozen=True, slots=True)
class YoloBoxDetection:
    """Normalized [0, 1] object detection in EXIF-normalized original image space."""

    class_id: int
    defect_type: str
    confidence: float
    x: float
    y: float
    width: float
    height: float


@dataclass(frozen=True, slots=True)
class YoloOnnxOutput:
    """Raw output and timing from ONNX Runtime YOLO execution."""

    detections: list[YoloBoxDetection]
    duration_ms: float
    input_size: tuple[int, int]


def letterbox_rgb(
    rgb_array: np.ndarray,
    new_shape: tuple[int, int] = (640, 640),
    pad_color: tuple[int, int, int] = (114, 114, 114),
) -> tuple[np.ndarray, float, tuple[int, int]]:
    """Resize preserving aspect ratio with symmetric padding; returns (image, ratio, (pad_w, pad_h))."""
    orig_h, orig_w = rgb_array.shape[:2]
    target_w, target_h = new_shape
    ratio = min(target_w / float(orig_w), target_h / float(orig_h))
    unpad_w = max(1, int(round(orig_w * ratio)))
    unpad_h = max(1, int(round(orig_h * ratio)))

    resized = cv2.resize(rgb_array, (unpad_w, unpad_h), interpolation=cv2.INTER_LINEAR)
    dw = (target_w - unpad_w) / 2.0
    dh = (target_h - unpad_h) / 2.0
    top, bottom = int(round(dh - 0.1)), int(round(dh + 0.1))
    left, right = int(round(dw - 0.1)), int(round(dw + 0.1))
    padded = cv2.copyMakeBorder(
        resized,
        top,
        bottom,
        left,
        right,
        cv2.BORDER_CONSTANT,
        value=pad_color,
    )
    if padded.shape[:2] != (target_h, target_w):
        padded = cv2.resize(padded, (target_w, target_h), interpolation=cv2.INTER_LINEAR)
    return padded, ratio, (left, top)


def render_yolo_annotated_jpeg(
    rgb_array: np.ndarray,
    detections: list[YoloBoxDetection],
    *,
    jpeg_quality: int = 90,
) -> bytes:
    """Draw deterministic high-contrast bounding boxes + labels onto RGB array and encode JPEG."""
    bgr = cv2.cvtColor(rgb_array.copy(), cv2.COLOR_RGB2BGR)
    img_h, img_w = bgr.shape[:2]
    palette = [
        (36, 36, 235),
        (0, 165, 255),
        (255, 140, 0),
        (200, 50, 200),
    ]
    for idx, det in enumerate(detections):
        x1 = max(0, min(img_w - 1, int(round(det.x * img_w))))
        y1 = max(0, min(img_h - 1, int(round(det.y * img_h))))
        x2 = max(x1 + 1, min(img_w, int(round((det.x + det.width) * img_w))))
        y2 = max(y1 + 1, min(img_h, int(round((det.y + det.height) * img_h))))
        color = palette[idx % len(palette)]
        thickness = max(2, int(round(min(img_w, img_h) / 240.0)))
        cv2.rectangle(bgr, (x1, y1), (x2, y2), color, thickness)
        label = f"{det.defect_type} {det.confidence:.2f}"
        font_scale = max(0.45, min(0.9, img_w / 1000.0))
        (tw, th), baseline = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, font_scale, 1)
        box_y1 = max(0, y1 - th - baseline - 6)
        cv2.rectangle(bgr, (x1, box_y1), (min(img_w, x1 + tw + 8), box_y1 + th + baseline + 6), color, -1)
        cv2.putText(
            bgr,
            label,
            (x1 + 4, box_y1 + th + 2),
            cv2.FONT_HERSHEY_SIMPLEX,
            font_scale,
            (255, 255, 255),
            1,
            cv2.LINE_AA,
        )

    rgb_out = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    buf = io.BytesIO()
    Image.fromarray(rgb_out).save(buf, format="JPEG", quality=jpeg_quality)
    return buf.getvalue()


def _parse_embedded_names(session: Any) -> dict[int, str]:
    """Read embedded class id -> name mapping from Ultralytics ONNX metadata when present."""
    try:
        meta = session.get_modelmeta().custom_metadata_map or {}
        raw_names = meta.get("names")
        if not raw_names:
            return {}
        parsed = ast.literal_eval(raw_names)
        if isinstance(parsed, dict):
            return {int(k): str(v) for k, v in parsed.items()}
        if isinstance(parsed, list):
            return {idx: str(v) for idx, v in enumerate(parsed)}
    except Exception:
        return {}
    return {}


class OnnxYoloDetector:
    """Thread-safe ONNX Runtime inference engine for exported YOLO26s (NMS-free [1, 300, 6]) and YOLOv8 graphs."""

    def __init__(
        self,
        onnx_path: Path,
        *,
        class_mapping: dict[int | str, str] | None = None,
        input_size: tuple[int, int] = (640, 640),
        iou_threshold: float = 0.50,
    ) -> None:
        import onnxruntime as ort

        self._onnx_path = Path(onnx_path).resolve()
        self._input_size = input_size
        self._iou_threshold = iou_threshold
        self._session = ort.InferenceSession(
            str(self._onnx_path),
            providers=["CPUExecutionProvider"],
        )
        self._input_name = self._session.get_inputs()[0].name
        embedded = _parse_embedded_names(self._session)
        if class_mapping:
            self._class_mapping = {int(k): str(v) for k, v in class_mapping.items()}
        else:
            self._class_mapping = embedded

    @property
    def class_mapping(self) -> dict[int, str]:
        return dict(self._class_mapping)

    @property
    def is_coco_pretrained(self) -> bool:
        return len(self._class_mapping) == 80 and self._class_mapping.get(0) == "person"

    def predict(
        self,
        rgb_array: np.ndarray,
        *,
        confidence_threshold: float = 0.25,
    ) -> YoloOnnxOutput:
        started = time.perf_counter()
        orig_h, orig_w = rgb_array.shape[:2]
        padded, ratio, (pad_w, pad_h) = letterbox_rgb(rgb_array, self._input_size)
        tensor = padded.astype(np.float32) / 255.0
        tensor = np.transpose(tensor, (2, 0, 1))[None, ...]  # NCHW

        outputs = self._session.run(None, {self._input_name: tensor})
        raw = np.asarray(outputs[0])
        detections = self._decode_predictions(
            raw=raw,
            orig_w=orig_w,
            orig_h=orig_h,
            ratio=ratio,
            pad_w=pad_w,
            pad_h=pad_h,
            confidence_threshold=confidence_threshold,
        )
        elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
        return YoloOnnxOutput(
            detections=detections,
            duration_ms=elapsed_ms,
            input_size=self._input_size,
        )

    def _decode_predictions(
        self,
        *,
        raw: np.ndarray,
        orig_w: int,
        orig_h: int,
        ratio: float,
        pad_w: int,
        pad_h: int,
        confidence_threshold: float,
    ) -> list[YoloBoxDetection]:
        # Remove batch dim if shape is (1, ...)
        if raw.ndim == 3 and raw.shape[0] == 1:
            raw = raw[0]

        if raw.ndim != 2 or raw.size == 0:
            return []

        boxes_xywh: list[list[float]] = []
        scores: list[float] = []
        class_ids: list[int] = []

        # Case A: post-NMS format [N, 6] => [x1, y1, x2, y2, score, class_id]
        if raw.shape[1] == 6:
            for row in raw:
                x1, y1, x2, y2, conf, cls_val = [float(v) for v in row]
                if conf < confidence_threshold:
                    continue
                boxes_xywh.append([x1, y1, max(0.0, x2 - x1), max(0.0, y2 - y1)])
                scores.append(conf)
                class_ids.append(int(round(cls_val)))
        else:
            # Case B: standard Ultralytics head output [4+nc, N] (or transposed [N, 4+nc])
            expected_ch = 4 + len(self._class_mapping) if self._class_mapping else None
            if (
                expected_ch is not None
                and raw.shape[0] == expected_ch
                and raw.shape[1] != expected_ch
            ) or (raw.shape[0] < raw.shape[1]):
                preds = raw.T  # -> [N, 4+nc]
            else:
                preds = raw
            if preds.shape[1] < 5:
                return []
            cls_scores = preds[:, 4:]
            best_cls = np.argmax(cls_scores, axis=1)
            best_conf = cls_scores[np.arange(len(preds)), best_cls]
            mask = best_conf >= confidence_threshold
            for row, conf, cls_id in zip(preds[mask], best_conf[mask], best_cls[mask]):
                cx, cy, bw, bh = [float(v) for v in row[:4]]
                boxes_xywh.append([cx - bw / 2.0, cy - bh / 2.0, bw, bh])
                scores.append(float(conf))
                class_ids.append(int(cls_id))

        if not boxes_xywh:
            return []

        keep_indices: Any
        if raw.shape[1] == 6:
            keep_indices = list(range(len(boxes_xywh)))
        else:
            nms_res = cv2.dnn.NMSBoxes(
                boxes_xywh,
                scores,
                score_threshold=confidence_threshold,
                nms_threshold=self._iou_threshold,
            )
            keep_indices = [int(i) for i in np.asarray(nms_res).flatten()] if len(nms_res) > 0 else []

        results: list[YoloBoxDetection] = []
        for idx in keep_indices:
            bx, by, bw, bh = boxes_xywh[idx]
            # Undo letterbox padding & scale into original pixel space, then normalize to [0, 1].
            x1_orig = (bx - pad_w) / ratio
            y1_orig = (by - pad_h) / ratio
            x2_orig = (bx + bw - pad_w) / ratio
            y2_orig = (by + bh - pad_h) / ratio

            nx1 = max(0.0, min(1.0, x1_orig / float(orig_w)))
            ny1 = max(0.0, min(1.0, y1_orig / float(orig_h)))
            nx2 = max(0.0, min(1.0, x2_orig / float(orig_w)))
            ny2 = max(0.0, min(1.0, y2_orig / float(orig_h)))
            nw = nx2 - nx1
            nh = ny2 - ny1
            if nw <= 0.0 or nh <= 0.0:
                continue

            cid = class_ids[idx]
            label = self._class_mapping.get(cid, f"class_{cid}")
            results.append(
                YoloBoxDetection(
                    class_id=cid,
                    defect_type=label,
                    confidence=max(0.0, min(1.0, float(scores[idx]))),
                    x=round(nx1, 6),
                    y=round(ny1, 6),
                    width=round(nw, 6),
                    height=round(nh, 6),
                )
            )
        return results


@lru_cache(maxsize=4)
def get_cached_yolo_detector(
    onnx_path: str,
    *,
    input_size: tuple[int, int] = (640, 640),
    iou_threshold: float = 0.50,
    class_mapping_items: tuple[tuple[int, str], ...] | None = None,
) -> OnnxYoloDetector:
    """Reuse loaded CPU ONNX Runtime session across frames/videos to conserve RAM."""
    mapping = {int(k): v for k, v in class_mapping_items} if class_mapping_items else None
    return OnnxYoloDetector(
        Path(onnx_path),
        class_mapping=mapping,
        input_size=input_size,
        iou_threshold=iou_threshold,
    )
