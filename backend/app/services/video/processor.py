"""OpenCV frame sampling, conveyor-belt product detection, and multi-frame IoU tracking."""

from __future__ import annotations

import io
import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

logger = logging.getLogger(__name__)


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
class ObservationCrop:
    """Individual high-sharpness observation of a tracked product at a specific frame & timestamp."""

    frame_index: int
    timestamp_sec: float
    sharpness: float
    bbox: dict[str, float]
    confidence: float
    detector_source: str
    detected_label: str
    crop_jpeg_bytes: bytes


@dataclass(slots=True)
class ExtractedProductTrack:
    """Unique tracked product across conveyor-belt video frames with sharpest observations."""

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
    detected_label: str = "conveyor_object"
    observations: list[ObservationCrop] = field(default_factory=list)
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
    decoded_frames: int = 0
    skipped_frames: int = 0
    corrupted_frames: int = 0
    yolo_detector_active: bool = False
    yolo_detections_count: int = 0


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


def _is_plausible_product_box(nx: float, ny: float, nw: float, nh: float) -> bool:
    """Reject degenerate edge-border slivers and tiny noise artifacts."""
    area = nw * nh
    if area < 0.004 or area > 0.88:
        return False
    if nw < 0.03 or nh < 0.03:
        return False
    aspect = max(nw / max(nh, 1e-6), nh / max(nw, 1e-6))
    if aspect > 8.5:
        return False
    # Thin ribbon clamped against top or bottom edge is typically a static lighting/rail shadow.
    if nh < 0.09 and (ny <= 0.015 or (ny + nh) >= 0.985):
        return False
    return True


def _merge_adjacent_detections(
    detections: list[FrameDetection],
    *,
    gap: float = 0.04,
) -> list[FrameDetection]:
    """Merge fragmented sub-boxes belonging to the same physical product (e.g. dark PCB border splits)."""
    if len(detections) <= 1:
        return detections
    boxes = [[d.x, d.y, d.width, d.height, d.confidence] for d in detections]
    src = detections[0].detector_source
    lbl = detections[0].detected_label
    changed = True
    while changed:
        changed = False
        merged: list[list[float]] = []
        used = [False] * len(boxes)
        for i in range(len(boxes)):
            if used[i]:
                continue
            x1, y1, w1, h1, c1 = boxes[i]
            ax2, ay2 = x1 + w1, y1 + h1
            used[i] = True
            for j in range(i + 1, len(boxes)):
                if used[j]:
                    continue
                bx1, by1, bw, bh, c2 = boxes[j]
                bx2, by2 = bx1 + bw, by1 + bh
                # Overlap or within normalized gap
                if (
                    x1 - gap <= bx2
                    and ax2 + gap >= bx1
                    and y1 - gap <= by2
                    and ay2 + gap >= by1
                ):
                    nx1 = min(x1, bx1)
                    ny1 = min(y1, by1)
                    nx2 = max(ax2, bx2)
                    ny2 = max(ay2, by2)
                    x1, y1, w1, h1 = nx1, ny1, nx2 - nx1, ny2 - ny1
                    ax2, ay2 = nx2, ny2
                    c1 = max(c1, c2)
                    used[j] = True
                    changed = True
            merged.append([x1, y1, w1, h1, c1])
        boxes = merged
    out: list[FrameDetection] = []
    for x, y, w, h, conf in boxes:
        if _is_plausible_product_box(x, y, w, h):
            out.append(
                FrameDetection(
                    x=round(x, 6),
                    y=round(y, 6),
                    width=round(w, 6),
                    height=round(h, 6),
                    confidence=round(conf, 4),
                    detector_source=src,
                    detected_label=lbl,
                )
            )
    return out


def _build_temporal_background_small(
    video_path: Path,
    *,
    reported_frames: int,
    target_size: tuple[int, int] = (320, 180),
) -> np.ndarray | None:
    """Sample evenly spaced frames and estimate conveyor belt background from lowest-clutter frames."""
    if reported_frames < 6:
        return None
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return None
    try:
        indices = np.linspace(0, max(0, reported_frames - 1), num=min(16, reported_frames)).astype(int)
        samples: list[tuple[float, np.ndarray]] = []
        for idx in indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
            ok, frame = cap.read()
            if not ok or frame is None or frame.size == 0:
                continue
            gray = cv2.cvtColor(cv2.resize(frame, target_size), cv2.COLOR_BGR2GRAY)
            blur = cv2.GaussianBlur(gray, (5, 5), 0)
            edge_energy = float(cv2.Laplacian(blur, cv2.CV_32F).var())
            samples.append((edge_energy, blur))
        if len(samples) < 4:
            return None
        # Prefer genuinely empty-belt quiet frames when present (low Laplacian edge energy);
        # otherwise use pixel-wise median across all frames so moving parts cancel out cleanly.
        quiet_frames = [s[1] for s in samples if s[0] < 12.0]
        if len(quiet_frames) >= 2:
            pool = quiet_frames
        else:
            pool = [s[1] for s in samples]
        return np.median(np.stack(pool, axis=0), axis=0).astype(np.uint8)
    except Exception:
        return None
    finally:
        cap.release()


def _detect_temporal_foreground(
    bgr_frame: np.ndarray,
    bg_gray_small: np.ndarray,
) -> list[FrameDetection]:
    """Detect moving foreground conveyor products against temporal median background."""
    small_h, small_w = bg_gray_small.shape[:2]
    small_gray = cv2.cvtColor(cv2.resize(bgr_frame, (small_w, small_h)), cv2.COLOR_BGR2GRAY)
    small_blur = cv2.GaussianBlur(small_gray, (5, 5), 0)
    diff = cv2.absdiff(small_blur, bg_gray_small)
    _, thresh = cv2.threshold(diff, 24, 255, cv2.THRESH_BINARY)

    kernel_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    kernel_close = cv2.getStructuringElement(cv2.MORPH_RECT, (13, 13))
    opened = cv2.morphologyEx(thresh, cv2.MORPH_OPEN, kernel_open, iterations=1)
    closed = cv2.morphologyEx(opened, cv2.MORPH_CLOSE, kernel_close, iterations=2)
    # Trim the ~2px edge halo introduced by GaussianBlur(5, 5) so dark conveyor borders stay out of PatchCore crops.
    tight = cv2.erode(closed, cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3)), iterations=1)

    contours, _ = cv2.findContours(tight, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    detections: list[FrameDetection] = []
    for cnt in contours:
        x, y, bw, bh = cv2.boundingRect(cnt)
        nx, ny, nw, nh = x / float(small_w), y / float(small_h), bw / float(small_w), bh / float(small_h)
        if not _is_plausible_product_box(nx, ny, nw, nh):
            continue
        detections.append(
            FrameDetection(
                x=round(nx, 6),
                y=round(ny, 6),
                width=round(nw, 6),
                height=round(nh, 6),
                confidence=0.72,
                detector_source="temporal_foreground_cv",
                detected_label="moving_product",
            )
        )
    return _merge_adjacent_detections(detections)


def _detect_conveyor_contours(bgr_frame: np.ndarray) -> list[FrameDetection]:
    """Deterministic single-frame spatial foreground fallback for static/short clips."""
    h, w = bgr_frame.shape[:2]
    gray = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)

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
        if bw < 16 or bh < 16:
            continue
        nx, ny, nw, nh = x / float(w), y / float(h), bw / float(w), bh / float(h)
        if not _is_plausible_product_box(nx, ny, nw, nh):
            continue
        detections.append(
            FrameDetection(
                x=round(nx, 6),
                y=round(ny, 6),
                width=round(nw, 6),
                height=round(nh, 6),
                confidence=0.65,
                detector_source="conveyor_contour_detector",
                detected_label="conveyor_object",
            )
        )
    return detections


def _crop_to_jpeg_bytes(bgr_frame: np.ndarray, bbox: tuple[float, float, float, float]) -> bytes:
    h, w = bgr_frame.shape[:2]
    x, y, bw, bh = bbox
    # Keep crop tight to the detected product box so empty conveyor edges do not trigger PatchCore false anomalies.
    x1 = max(0, int(round(x * w)))
    y1 = max(0, int(round(y * h)))
    x2 = min(w, int(round((x + bw) * w)))
    y2 = min(h, int(round((y + bh) * h)))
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
    detected_label: str
    best_crop_bytes: bytes
    top_observations: list[ObservationCrop] = field(default_factory=list)
    observations: int = 1
    missed_samples: int = 0
    was_occluded: bool = False

    def record_observation(
        self,
        *,
        frame_idx: int,
        ts_sec: float,
        sharpness: float,
        bbox: tuple[float, float, float, float],
        confidence: float,
        detector_source: str,
        detected_label: str,
        frame: np.ndarray,
        max_keep: int,
    ) -> None:
        if (
            len(self.top_observations) >= max_keep
            and sharpness <= min(obs.sharpness for obs in self.top_observations)
        ):
            return
        crop_bytes = _crop_to_jpeg_bytes(frame, bbox)
        obs = ObservationCrop(
            frame_index=frame_idx,
            timestamp_sec=ts_sec,
            sharpness=round(sharpness, 2),
            bbox={"x": bbox[0], "y": bbox[1], "width": bbox[2], "height": bbox[3]},
            confidence=round(confidence, 4),
            detector_source=detector_source,
            detected_label=detected_label,
            crop_jpeg_bytes=crop_bytes,
        )
        self.top_observations.append(obs)
        self.top_observations.sort(key=lambda o: o.sharpness, reverse=True)
        if len(self.top_observations) > max_keep:
            self.top_observations = self.top_observations[:max_keep]


def extract_and_track_products(
    video_path: Path,
    *,
    sample_fps: float = 3.0,
    max_sampled_frames: int = 180,
    blur_threshold: float = 20.0,
    yolo_onnx_path: Path | None = None,
    product_family: str | None = None,
    confidence_threshold: float = 0.25,
    max_observations_per_track: int = 3,
    progress_callback: Callable[[int, int, int], None] | None = None,
) -> VideoProcessingOutput:
    """Decode full video, detect products across sampled frames, track uniquely, and keep sharpest observations."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError("Unable to open video file for frame extraction.")

    yolo_detector = None
    yolo_active = False
    if yolo_onnx_path is not None and Path(yolo_onnx_path).is_file():
        try:
            from ai_model.yolo.onnx_runner import get_cached_yolo_detector

            yolo_detector = get_cached_yolo_detector(str(Path(yolo_onnx_path).resolve()))
            yolo_active = True
        except Exception as exc:
            logger.warning("Failed to initialize YOLO26s ONNX detector cleanly: %s", exc.__class__.__name__)
            yolo_detector = None
            yolo_active = False

    try:
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
        if fps <= 0.0 or fps > 240.0:
            fps = 25.0
        reported_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)

        bg_gray_small = _build_temporal_background_small(
            video_path,
            reported_frames=reported_frames,
        )

        stride = max(1, int(round(fps / max(0.25, sample_fps))))
        if reported_frames > 0 and (reported_frames / stride) > max_sampled_frames:
            stride = max(1, int(np.ceil(reported_frames / max_sampled_frames)))

        sampled = 0
        decoded_frames = 0
        skipped_frames = 0
        corrupted_frames = 0
        empty_frames = 0
        blurry_frames = 0
        yolo_detections_total = 0
        frame_idx = 0

        active_tracks: list[_ActiveTrack] = []
        finished_tracks: list[_ActiveTrack] = []
        next_track_num = 1
        max_missed = 3
        # Only use COCO pretrained YOLO classes for container/bottle localization;
        # industrial families (PCBs, metal, plastics, fabrics) rely on temporal foreground segmentation
        # so COCO labels like "cup"/"cell phone" never split a single board/part.
        use_coco_for_localization = (product_family or "").lower() in {
            "",
            "bottles_packaging",
        }
        coco_allowed_labels = {"bottle", "cup", "wine glass", "vase", "bowl"}

        while True:
            ok, frame = cap.read()
            if not ok or frame is None:
                if reported_frames > 0 and frame_idx < max(0, reported_frames - 2):
                    corrupted_frames += 1
                    frame_idx += 1
                    if corrupted_frames <= 5 and frame_idx < reported_frames:
                        continue
                break
            if frame.size == 0:
                corrupted_frames += 1
                frame_idx += 1
                continue

            decoded_frames += 1
            if width <= 0 or height <= 0:
                height, width = frame.shape[:2]

            if frame_idx % stride == 0 and sampled < max_sampled_frames:
                sampled += 1
                ts_sec = round(frame_idx / fps, 3)
                sharpness = _compute_sharpness(frame)
                if sharpness < blur_threshold:
                    blurry_frames += 1

                detections: list[FrameDetection] = []
                if yolo_detector is not None and (not yolo_detector.is_coco_pretrained or use_coco_for_localization):
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    y_out = yolo_detector.predict(rgb, confidence_threshold=confidence_threshold)
                    for d in y_out.detections:
                        if yolo_detector.is_coco_pretrained and d.defect_type.lower() not in coco_allowed_labels:
                            continue
                        if not _is_plausible_product_box(d.x, d.y, d.width, d.height):
                            continue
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
                    yolo_detections_total += len(detections)

                if not detections and bg_gray_small is not None:
                    detections = _detect_temporal_foreground(frame, bg_gray_small)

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
                        if iou_val >= 0.12 or dist_val <= 0.22:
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
                        tr.record_observation(
                            frame_idx=frame_idx,
                            ts_sec=ts_sec,
                            sharpness=sharpness,
                            bbox=d_box,
                            confidence=det.confidence,
                            detector_source=det.detector_source,
                            detected_label=det.detected_label,
                            frame=frame,
                            max_keep=max_observations_per_track,
                        )
                        if sharpness >= tr.best_sharpness:
                            tr.best_sharpness = sharpness
                            tr.best_frame_idx = frame_idx
                            tr.best_ts = ts_sec
                            tr.best_bbox = d_box
                            tr.best_confidence = det.confidence
                            tr.detector_source = det.detector_source
                            tr.detected_label = det.detected_label
                            tr.best_crop_bytes = tr.top_observations[0].crop_jpeg_bytes

                for t_idx in sorted(unmatched_tracks, reverse=True):
                    tr = active_tracks[t_idx]
                    tr.missed_samples += 1
                    if tr.missed_samples > max_missed:
                        finished_tracks.append(active_tracks.pop(t_idx))

                for d_idx, det in enumerate(detections):
                    if d_idx in matched_dets:
                        continue
                    d_box = (det.x, det.y, det.width, det.height)
                    crop_bytes = _crop_to_jpeg_bytes(frame, d_box)
                    first_obs = ObservationCrop(
                        frame_index=frame_idx,
                        timestamp_sec=ts_sec,
                        sharpness=round(sharpness, 2),
                        bbox={"x": d_box[0], "y": d_box[1], "width": d_box[2], "height": d_box[3]},
                        confidence=round(det.confidence, 4),
                        detector_source=det.detector_source,
                        detected_label=det.detected_label,
                        crop_jpeg_bytes=crop_bytes,
                    )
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
                            detected_label=det.detected_label,
                            best_crop_bytes=crop_bytes,
                            top_observations=[first_obs],
                        )
                    )
                    next_track_num += 1

                if progress_callback is not None and (sampled % 4 == 0 or sampled == 1):
                    est_total_samples = (
                        max(sampled, int(np.ceil(reported_frames / stride)))
                        if reported_frames > 0
                        else max(sampled, 10)
                    )
                    progress_callback(
                        sampled,
                        est_total_samples,
                        len(finished_tracks) + len(active_tracks),
                    )
            else:
                skipped_frames += 1

            frame_idx += 1

        if decoded_frames == 0 or sampled == 0:
            raise ValueError("Zero valid frames could be decoded from this video; file may be empty or corrupted.")

        finished_tracks.extend(active_tracks)
        finished_tracks.sort(key=lambda t: t.track_id)

        total_frames = decoded_frames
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
                    detected_label=tr.detected_label,
                    tracking_status=status,
                    observation_count=tr.observations,
                    crop_jpeg_bytes=tr.best_crop_bytes,
                    observations=list(tr.top_observations),
                    limitations=limitations,
                )
            )

        notes: list[str] = []
        if not tracks_out:
            notes.append("No conveyor-belt products were detected across the inspected video frames.")
        if yolo_active and yolo_detections_total == 0 and tracks_out:
            notes.append(
                "COCO-pretrained YOLO26s detected 0 general object classes on these conveyor frames; "
                "temporal foreground/contour tracking localized moving product regions."
            )
        if blurry_frames > 0:
            notes.append(f"{blurry_frames} sampled frame(s) exhibited low sharpness (blur_threshold={blur_threshold}).")
        if corrupted_frames > 0:
            notes.append(f"{corrupted_frames} frame read(s) failed or returned corrupted frame data.")

        return VideoProcessingOutput(
            width=width,
            height=height,
            fps=round(fps, 3),
            total_frames=total_frames,
            decoded_frames=decoded_frames,
            duration_seconds=duration_sec,
            sampled_frames=sampled,
            skipped_frames=skipped_frames,
            corrupted_frames=corrupted_frames,
            empty_frames=empty_frames,
            blurry_frames=blurry_frames,
            tracking_failures_count=tracking_failures,
            tracks=tracks_out,
            notes=notes,
            yolo_detector_active=yolo_active,
            yolo_detections_count=yolo_detections_total,
        )
    finally:
        cap.release()
