"""OpenCV frame sampling, conveyor-belt product detection, and multi-frame IoU tracking."""

from __future__ import annotations

import io
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


@dataclass(slots=True)
class FrameDetection:
    """Single-frame normalized bounding box detection."""

    x: float
    y: float
    width: float
    height: float
    confidence: float
    detector_source: str
    detected_label: str


@dataclass(slots=True)
class ExtractedProductTrack:
    """Unique tracked product across conveyor-belt video frames with sharpest crop."""

    tracking_label: str
    first_timestamp_sec: float
    last_timestamp_sec: float
    best_frame_index: int
    best_timestamp_sec: float
    best_frame_sharpness: float
    best_bbox: dict[str, float]
    detection_confidence: float
    detector_source: str
    tracking_status: str  # "tracked" | "low_confidence" | "occluded_or_lost"
    observation_count: int
    crop_jpeg_bytes: bytes
    limitations: list[str] = field(default_factory=list)


@dataclass(slots=True)
class VideoProcessingOutput:
    """Complete frame sampling and product tracking result for a video."""

    width: int
    height: int
    fps: float
    total_frames: int
    duration_seconds: float
    sampled_frames: int
    empty_frames: int
    blurry_frames: int
    tracking_failures_count: int
    tracks: list[ExtractedProductTrack]
    notes: list[str]


def _compute_sharpness(bgr_frame: np.ndarray) -> float:
    gray = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2GRAY)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def _iou(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> float:
    ax1, ay1, aw, ah = a
    bx1, by1, bw, bh = b
    ax2, ay2 = ax1 + aw, ay1 + ah
    bx2, by2 = bx1 + bw, by1 + bh
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0.0:
        return 0.0
    union = aw * ah + bw * bh - inter
    return inter / union if union > 0.0 else 0.0


def _centroid_dist(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> float:
    acx, acy = a[0] + a[2] / 2.0, a[1] + a[3] / 2.0
    bcx, bcy = b[0] + b[2] / 2.0, b[1] + b[3] / 2.0
    return float(np.hypot(acx - bcx, acy - bcy))


def _detect_conveyor_contours(bgr_frame: np.ndarray) -> list[FrameDetection]:
    """Deterministic foreground/contour object detector for industrial parts on a conveyor belt."""
    h, w = bgr_frame.shape[:2]
    frame_area = float(h * w)
    gray = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)

    # Estimate background luminance from frame border median so both light and dark belts work.
    border = np.concatenate([blurred[0, :], blurred[-1, :], blurred[:, 0], blurred[:, -1]])
    bg_val = float(np.median(border))
    diff = np.abs(blurred.astype(np.float32) - bg_val).astype(np.uint8)
    _, thresh = cv2.threshold(diff, 22, 255, cv2.THRESH_BINARY)

    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7))
    closed = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, kernel, iterations=2)
    opened = cv2.morphologyEx(closed, cv2.MORPH_OPEN, kernel, iterations=1)

    contours, _ = cv2.findContours(opened, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    detections: list[FrameDetection] = []
    for cnt in contours:
        x, y, bw, bh = cv2.boundingRect(cnt)
        area = float(bw * bh)
        if area < frame_area * 0.008 or area > frame_area * 0.85:
            continue
        if bw < 16 or bh < 16:
            continue
        detections.append(
            FrameDetection(
                x=round(x / w, 6),
                y=round(y / h, 6),
                width=round(bw / w, 6),
                height=round(bh / h, 6),
                confidence=0.80,
                detector_source="conveyor_contour_detector",
                detected_label="conveyor_object",
            )
        )
    return detections


def _crop_to_jpeg_bytes(bgr_frame: np.ndarray, bbox: tuple[float, float, float, float]) -> bytes:
    h, w = bgr_frame.shape[:2]
    x, y, bw, bh = bbox
    pad_x = bw * 0.06
    pad_y = bh * 0.06
    x1 = max(0, int(round((x - pad_x) * w)))
    y1 = max(0, int(round((y - pad_y) * h)))
    x2 = min(w, int(round((x + bw + pad_x) * w)))
    y2 = min(h, int(round((y + bh + pad_y) * h)))
    if x2 <= x1 or y2 <= y1:
        x1, y1, x2, y2 = 0, 0, w, h
    crop_rgb = cv2.cvtColor(bgr_frame[y1:y2, x1:x2], cv2.COLOR_BGR2RGB)
    buf = io.BytesIO()
    Image.fromarray(crop_rgb).save(buf, format="JPEG", quality=92)
    return buf.getvalue()


@dataclass(slots=True)
class _ActiveTrack:
    track_id: int
    first_ts: float
    last_ts: float
    last_bbox: tuple[float, float, float, float]
    best_frame_idx: int
    best_ts: float
    best_sharpness: float
    best_bbox: tuple[float, float, float, float]
    best_confidence: float
    detector_source: str
    best_crop_bytes: bytes
    observations: int = 1
    missed_samples: int = 0
    was_occluded: bool = False


def extract_and_track_products(
    video_path: Path,
    *,
    sample_fps: float = 2.0,
    max_sampled_frames: int = 120,
    blur_threshold: float = 20.0,
    yolo_onnx_path: Path | None = None,
) -> VideoProcessingOutput:
    """Sample frames from video, detect conveyor products, track without duplicates, and select sharpest crop."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError("Unable to open video file for frame extraction.")

    yolo_detector = None
    if yolo_onnx_path is not None and Path(yolo_onnx_path).is_file():
        try:
            from ai_model.yolo.onnx_runner import OnnxYoloDetector

            yolo_detector = OnnxYoloDetector(Path(yolo_onnx_path))
        except Exception:
            yolo_detector = None

    try:
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
        if fps <= 0.0 or fps > 240.0:
            fps = 25.0
        reported_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)

        stride = max(1, int(round(fps / max(0.25, sample_fps))))
        if reported_frames > 0 and (reported_frames / stride) > max_sampled_frames:
            stride = max(1, int(np.ceil(reported_frames / max_sampled_frames)))

        sampled = 0
        empty_frames = 0
        blurry_frames = 0
        frame_idx = 0

        active_tracks: list[_ActiveTrack] = []
        finished_tracks: list[_ActiveTrack] = []
        next_track_num = 1
        max_missed = 3

        while True:
            ok, frame = cap.read()
            if not ok or frame is None:
                break
            if width <= 0 or height <= 0:
                height, width = frame.shape[:2]

            if frame_idx % stride == 0 and sampled < max_sampled_frames:
                sampled += 1
                ts_sec = round(frame_idx / fps, 3)
                sharpness = _compute_sharpness(frame)
                if sharpness < blur_threshold:
                    blurry_frames += 1

                detections: list[FrameDetection] = []
                if yolo_detector is not None:
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    y_out = yolo_detector.predict(rgb, confidence_threshold=0.25)
                    for d in y_out.detections:
                        detections.append(
                            FrameDetection(
                                x=d.x,
                                y=d.y,
                                width=d.width,
                                height=d.height,
                                confidence=d.confidence,
                                detector_source="yolo26s_onnx",
                                detected_label=d.defect_type,
                            )
                        )

                if not detections:
                    detections = _detect_conveyor_contours(frame)

                if not detections:
                    empty_frames += 1

                # Match detections to active tracks (IoU first, centroid distance fallback).
                unmatched_tracks = set(range(len(active_tracks)))
                matched_dets: set[int] = set()

                for d_idx, det in enumerate(detections):
                    d_box = (det.x, det.y, det.width, det.height)
                    best_t_idx: int | None = None
                    best_score = 0.0
                    for t_idx in list(unmatched_tracks):
                        tr = active_tracks[t_idx]
                        iou_val = _iou(tr.last_bbox, d_box)
                        dist_val = _centroid_dist(tr.last_bbox, d_box)
                        if iou_val >= 0.15 or dist_val <= 0.22:
                            score = iou_val + max(0.0, 0.25 - dist_val)
                            if score > best_score:
                                best_score = score
                                best_t_idx = t_idx

                    if best_t_idx is not None:
                        unmatched_tracks.remove(best_t_idx)
                        matched_dets.add(d_idx)
                        tr = active_tracks[best_t_idx]
                        if tr.missed_samples > 0:
                            tr.was_occluded = True
                        tr.missed_samples = 0
                        tr.last_ts = ts_sec
                        tr.last_bbox = d_box
                        tr.observations += 1
                        if sharpness >= tr.best_sharpness:
                            tr.best_sharpness = sharpness
                            tr.best_frame_idx = frame_idx
                            tr.best_ts = ts_sec
                            tr.best_bbox = d_box
                            tr.best_confidence = det.confidence
                            tr.detector_source = det.detector_source
                            tr.best_crop_bytes = _crop_to_jpeg_bytes(frame, d_box)

                for t_idx in sorted(unmatched_tracks, reverse=True):
                    tr = active_tracks[t_idx]
                    tr.missed_samples += 1
                    if tr.missed_samples > max_missed:
                        finished_tracks.append(active_tracks.pop(t_idx))

                for d_idx, det in enumerate(detections):
                    if d_idx in matched_dets:
                        continue
                    d_box = (det.x, det.y, det.width, det.height)
                    active_tracks.append(
                        _ActiveTrack(
                            track_id=next_track_num,
                            first_ts=ts_sec,
                            last_ts=ts_sec,
                            last_bbox=d_box,
                            best_frame_idx=frame_idx,
                            best_ts=ts_sec,
                            best_sharpness=sharpness,
                            best_bbox=d_box,
                            best_confidence=det.confidence,
                            detector_source=det.detector_source,
                            best_crop_bytes=_crop_to_jpeg_bytes(frame, d_box),
                        )
                    )
                    next_track_num += 1

            frame_idx += 1

        finished_tracks.extend(active_tracks)
        finished_tracks.sort(key=lambda t: t.track_id)

        total_frames = frame_idx if frame_idx > 0 else reported_frames
        duration_sec = round(total_frames / fps, 3) if fps > 0 else 0.0

        tracks_out: list[ExtractedProductTrack] = []
        tracking_failures = 0
        for tr in finished_tracks:
            limitations: list[str] = []
            status = "tracked"
            if tr.was_occluded:
                status = "occluded_or_lost"
                limitations.append("Product experienced temporary occlusion between sampled frames.")
                tracking_failures += 1
            elif tr.best_sharpness < blur_threshold:
                status = "low_confidence"
                limitations.append("Best captured frame had low sharpness (motion blur).")
                tracking_failures += 1
            elif tr.observations == 1 and sampled > 2:
                status = "low_confidence"
                limitations.append("Product appeared in only 1 sampled frame; tracking confidence is low.")
                tracking_failures += 1

            bx, by, bw, bh = tr.best_bbox
            tracks_out.append(
                ExtractedProductTrack(
                    tracking_label=f"PRODUCT-{tr.track_id:04d}",
                    first_timestamp_sec=tr.first_ts,
                    last_timestamp_sec=tr.last_ts,
                    best_frame_index=tr.best_frame_idx,
                    best_timestamp_sec=tr.best_ts,
                    best_frame_sharpness=round(tr.best_sharpness, 2),
                    best_bbox={"x": bx, "y": by, "width": bw, "height": bh},
                    detection_confidence=round(tr.best_confidence, 4),
                    detector_source=tr.detector_source,
                    tracking_status=status,
                    observation_count=tr.observations,
                    crop_jpeg_bytes=tr.best_crop_bytes,
                    limitations=limitations,
                )
            )

        notes: list[str] = []
        if not tracks_out:
            notes.append("No conveyor-belt products were detected in the sampled frames.")
        if blurry_frames > 0:
            notes.append(f"{blurry_frames} sampled frame(s) exhibited low sharpness (blur_threshold={blur_threshold}).")

        return VideoProcessingOutput(
            width=width,
            height=height,
            fps=round(fps, 3),
            total_frames=total_frames,
            duration_seconds=duration_sec,
            sampled_frames=sampled,
            empty_frames=empty_frames,
            blurry_frames=blurry_frames,
            tracking_failures_count=tracking_failures,
            tracks=tracks_out,
            notes=notes,
        )
    finally:
        cap.release()
