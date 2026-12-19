"""Background worker processing uploaded conveyor-belt videos into tracked product inspections and PDF reports."""

from __future__ import annotations

import logging
import os
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select

from app.core.config import get_settings
from app.core.logging import redact_sensitive
from app.db.base import utc_now
from app.db.session import session_scope
from app.integrations.ai_model.contracts import ProductInferenceContext
from app.integrations.ai_model.measurement import measure_defect_area
from app.integrations.ai_model.orchestrator import get_inference_orchestrator
from app.integrations.ai_model.preprocessing import preprocess_image_bytes
from app.models.enums import (
    Decision,
    DefectSource,
    InspectionSource,
    InspectionStatus,
    ReferenceProfileStatus,
    Severity,
    VideoJobStatus,
)
from app.models.inspection import Defect, Inspection, ModelRun
from app.models.product import Product
from app.models.report import Report
from app.models.video_inspection import TrackedProduct, VideoInspection
from app.services.inspections.severity import classify_defect_severity
from app.services.quality_rules.engine import DefectScoringInput, evaluate_quality_decision
from app.services.quality_rules.service import get_effective_rules_for_product
from app.services.reports.pdf_builder import build_video_report_pdf
from app.services.storage import (
    BUCKET_INSPECTION_EVIDENCE,
    BUCKET_INSPECTION_IMAGES,
    BUCKET_INSPECTION_REPORTS,
    StorageBackend,
    build_scoped_object_key,
    get_storage_backend,
)
from app.services.video.processor import extract_and_track_products

logger = logging.getLogger(__name__)


def _safe_video_error(exc: Exception) -> str:
    cls_name = exc.__class__.__name__
    raw = str(exc)
    if "\\" in raw or ":/" in raw or "/" in raw:
        return f"Video processing failed ({cls_name})."
    cleaned = redact_sensitive(raw).strip()
    return f"{cls_name}: {cleaned[:240]}" if cleaned else f"Video processing failed ({cls_name})."


def _ensure_product_for_video(
    db,
    *,
    factory_id: uuid.UUID,
    product_id: uuid.UUID | None,
    product_family: str,
) -> Product:
    if product_id is not None:
        prod = db.scalar(
            select(Product).where(Product.id == product_id, Product.factory_id == factory_id)
        )
        if prod is not None:
            return prod

    auto_code = f"VIDEO-{product_family.upper()[:24]}"
    existing = db.scalar(
        select(Product).where(Product.factory_id == factory_id, Product.product_code == auto_code)
    )
    if existing is not None:
        return existing

    prod = Product(
        factory_id=factory_id,
        product_code=auto_code,
        name=f"Video Inspection ({product_family})",
        category=product_family,
        description="Auto-created product profile for conveyor-belt video inspections.",
        reference_profile_status=ReferenceProfileStatus.NOT_READY,
        inspection_criteria={"product_family": product_family},
    )
    db.add(prod)
    db.flush()
    return prod


def _build_product_explanation(
    *,
    tracking_label: str,
    tracking_status: str,
    limitations: list[str],
    known_status: str,
    known_name: str,
    known_count: int,
    anomaly_status: str,
    anomaly_score: float | None,
    quality_score: float | None,
    decision: Decision,
    rule_version: str,
) -> str:
    parts: list[str] = [f"{tracking_label}:"]
    if known_status == "success":
        parts.append(f"{known_name} ran ({known_count} object detection(s)).")
    else:
        parts.append(f"{known_name} unavailable ({known_status}).")

    if anomaly_status == "success":
        score_txt = f"{anomaly_score:.4f}" if anomaly_score is not None else "N/A"
        parts.append(f"PatchCore ran (anomaly_score={score_txt}).")
    else:
        parts.append("PatchCore anomaly model unavailable or insufficient normal reference data.")

    if limitations:
        parts.append("Tracking limitation: " + "; ".join(limitations))

    if quality_score is not None:
        parts.append(f"Quality score {quality_score:.1f}/100 (rule {rule_version}) -> {decision.value}.")
    else:
        parts.append(f"Insufficient model evidence for numeric score -> {decision.value}.")
    return " ".join(parts)


def process_video_inspection_job(
    video_id: uuid.UUID,
    *,
    storage: StorageBackend | None = None,
) -> None:
    """Process an uploaded conveyor-belt video end-to-end."""
    active_storage = storage or get_storage_backend()
    settings = get_settings()

    with session_scope() as db:
        video = db.scalar(select(VideoInspection).where(VideoInspection.id == video_id))
        if video is None:
            logger.warning("Video job skipped; record %s not found.", video_id)
            return
        if video.status == VideoJobStatus.COMPLETED and video.report_id is not None:
            return

        video.status = VideoJobStatus.PROCESSING
        video.started_at = utc_now()
        video.progress_percent = 5.0
        video.error_message = None

        factory_id = video.factory_id
        batch_id = video.batch_id
        product_family = video.product_family
        storage_key = video.storage_key
        ext = Path(video.original_filename).suffix.lower() or ".mp4"
        product = _ensure_product_for_video(
            db,
            factory_id=factory_id,
            product_id=video.product_id,
            product_family=product_family,
        )
        video.product_id = product.id
        product_id = product.id
        product_code = product.product_code
        product_category = product.category
        product_ref_status = product.reference_profile_status
        product_criteria = dict(product.inspection_criteria or {})
        vid_meta = dict(video.summary_json or {})
        if vid_meta.get("product_profile"):
            product_criteria["product_profile"] = vid_meta["product_profile"]
            product_criteria.setdefault("camera_view", vid_meta.get("camera_view", "top_down"))
        elif vid_meta.get("camera_view"):
            product_criteria["camera_view"] = vid_meta["camera_view"]

        # If an explicit product_profile has an approved PatchCore manifest on disk, enable PatchCore inference.
        if product_ref_status != ReferenceProfileStatus.READY and product_criteria.get("product_profile"):
            from app.integrations.ai_model.registry_bridge import (
                get_model_registry,
                resolve_ai_product_context,
            )

            probe_ctx = resolve_ai_product_context(
                product_id=product_id,
                product_context=ProductInferenceContext(
                    product_id=product_id,
                    product_code=product_code,
                    category=product_category,
                    inspection_criteria=product_criteria,
                ),
                settings=settings,
            )
            probe_res = get_model_registry(settings).resolve_model(
                model_type="patchcore_anomaly",
                product_context=probe_ctx,
                verify_checksum=True,
                require_approved=True,
            )
            if probe_res.resolved:
                product_ref_status = ReferenceProfileStatus.READY

        rule_version, rules_cfg = get_effective_rules_for_product(
            db, factory_id=factory_id, product_criteria=product_criteria
        )

    tmp_video_path: str | None = None
    proc_started = time.perf_counter()
    try:
        raw_video = active_storage.get_bytes(storage_key)
        fd, tmp_video_path = tempfile.mkstemp(prefix="vidproc-", suffix=ext)
        with os.fdopen(fd, "wb") as handle:
            handle.write(raw_video)

        sample_fps = float(vid_meta.get("sample_fps") or 3.0)
        with session_scope() as db:
            vid_row = db.scalar(select(VideoInspection).where(VideoInspection.id == video_id))
            if vid_row is not None:
                cur_sum = dict(vid_row.summary_json or {})
                cur_sum["current_stage"] = "EXTRACTING_FRAMES"
                vid_row.summary_json = cur_sum
                vid_row.progress_percent = 10.0

        def _on_frame_progress(sampled_cnt: int, est_total: int, tracks_cnt: int) -> None:
            ratio = min(1.0, float(sampled_cnt) / float(max(1, est_total)))
            with session_scope() as db:
                vid_row = db.scalar(select(VideoInspection).where(VideoInspection.id == video_id))
                if vid_row is not None:
                    vid_row.frames_inspected = sampled_cnt
                    vid_row.total_products_detected = tracks_cnt
                    vid_row.progress_percent = round(10.0 + ratio * 35.0, 1)
                    cur_sum = dict(vid_row.summary_json or {})
                    cur_sum["current_stage"] = "DETECTING_AND_TRACKING"
                    vid_row.summary_json = cur_sum

        yolo_onnx = (settings.AI_MODEL_ROOT / "weights" / "pretrained" / "yolo26s.onnx").resolve()
        proc_out = extract_and_track_products(
            Path(tmp_video_path),
            sample_fps=sample_fps,
            yolo_onnx_path=yolo_onnx if yolo_onnx.is_file() else None,
            product_family=product_family,
            progress_callback=_on_frame_progress,
        )

        with session_scope() as db:
            video = db.scalar(select(VideoInspection).where(VideoInspection.id == video_id))
            if video is None:
                return
            video.width = proc_out.width
            video.height = proc_out.height
            video.fps = proc_out.fps
            video.total_frames = proc_out.total_frames
            video.duration_seconds = proc_out.duration_seconds
            video.sampled_frames = proc_out.sampled_frames
            video.frames_inspected = proc_out.sampled_frames
            video.total_products_detected = len(proc_out.tracks)
            video.tracking_failures_count = proc_out.tracking_failures_count
            video.progress_percent = 45.0
            cur_sum = dict(video.summary_json or {})
            cur_sum.update(
                {
                    "current_stage": "ANALYSING_ANOMALIES",
                    "decoded_frames": proc_out.decoded_frames,
                    "sampled_frames": proc_out.sampled_frames,
                    "skipped_frames": proc_out.skipped_frames,
                    "corrupted_frames": proc_out.corrupted_frames,
                    "yolo_detector_active": proc_out.yolo_detector_active,
                    "yolo_detections_count": proc_out.yolo_detections_count,
                }
            )
            video.summary_json = cur_sum
            # Clean previous partial tracks on retry
            db.execute(delete(TrackedProduct).where(TrackedProduct.video_inspection_id == video_id))

        orchestrator = get_inference_orchestrator()
        product_ctx = ProductInferenceContext(
            product_id=product_id,
            product_code=product_code,
            category=product_category,
            inspection_criteria=product_criteria,
        )

        passed_cnt = 0
        failed_cnt = 0
        mr_cnt = 0
        partial_errors: list[str] = []
        thumbnails: dict[str, bytes] = {}
        total_tracks = max(1, len(proc_out.tracks))

        for idx, tr in enumerate(proc_out.tracks):
            try:
                crop_key = build_scoped_object_key(
                    BUCKET_INSPECTION_IMAGES,
                    f"{video_id}/{tr.tracking_label}.jpg",
                )
                crop_stored = active_storage.put_bytes(crop_key, tr.crop_jpeg_bytes, "image/jpeg")
                thumbnails[crop_key] = tr.crop_jpeg_bytes

                obs_crops = tr.observations if tr.observations else []
                obs_evals: list[dict[str, Any]] = []
                obs_runs: list[tuple[float, bool, Any, Any, dict[str, Any]]] = []
                best_combined = None
                best_preprocessed = None
                best_obs_anom = -1.0

                if obs_crops:
                    for obs in obs_crops[:3]:
                        pre = preprocess_image_bytes(obs.crop_jpeg_bytes)
                        res = orchestrator.run(
                            pre,
                            product_id=product_id,
                            reference_profile_status=product_ref_status,
                            product_context=product_ctx,
                            settings=settings,
                        )
                        obs_score: float | None = None
                        if res.anomaly_result.inference_status == "success":
                            raw_s = res.anomaly_result.parameters.get("observed_image_anomaly_score")
                            if isinstance(raw_s, (int, float)):
                                obs_score = float(raw_s)
                        obs_is_anom = bool(res.anomaly_result.anomalies)
                        obs_entry = {
                            "frame_index": obs.frame_index,
                            "timestamp_sec": obs.timestamp_sec,
                            "sharpness": obs.sharpness,
                            "anomaly_score": obs_score,
                            "is_anomalous": obs_is_anom,
                        }
                        obs_evals.append(obs_entry)
                        rank_val = obs_score if obs_score is not None else -0.5
                        obs_runs.append((rank_val, obs_is_anom, res, pre, obs_entry))
                        if best_combined is None or rank_val > best_obs_anom:
                            best_obs_anom = rank_val
                            best_combined = res
                            best_preprocessed = pre

                    # Multi-observation noise guard: if 3+ frames were evaluated and only 1 marginal
                    # frame spiked (< 1.35x threshold) while the median frame is Normal, do not let one
                    # noisy frame override the consensus of Normal frames.
                    eval_scores = sorted(r[0] for r in obs_runs if r[0] >= 0.0)
                    anom_runs = [r for r in obs_runs if r[1]]
                    if len(eval_scores) >= 3 and len(anom_runs) == 1:
                        median_val = eval_scores[len(eval_scores) // 2]
                        thr_val = float(
                            best_combined.anomaly_result.parameters.get(
                                "anomaly_threshold", settings.PATCHCORE_ANOMALY_THRESHOLD
                            )
                        )
                        if median_val < thr_val and anom_runs[0][0] < thr_val * 1.35:
                            normal_runs = sorted([r for r in obs_runs if not r[1]], key=lambda x: x[0])
                            if normal_runs:
                                rep = normal_runs[len(normal_runs) // 2]
                                best_combined = rep[2]
                                best_preprocessed = rep[3]

                    combined = best_combined
                    preprocessed = best_preprocessed
                else:
                    preprocessed = preprocess_image_bytes(tr.crop_jpeg_bytes)
                    combined = orchestrator.run(
                        preprocessed,
                        product_id=product_id,
                        reference_profile_status=product_ref_status,
                        product_context=product_ctx,
                        settings=settings,
                    )

                assert combined is not None and preprocessed is not None

                annotated_key: str | None = None
                heatmap_key: str | None = None
                scoring_inputs: list[DefectScoringInput] = []
                defect_rows: list[Defect] = []

                if combined.known_result.annotated_evidence_bytes is not None:
                    ev_key = build_scoped_object_key(
                        BUCKET_INSPECTION_EVIDENCE,
                        f"{video_id}/{tr.tracking_label}_yolo.jpg",
                    )
                    active_storage.put_bytes(
                        ev_key, combined.known_result.annotated_evidence_bytes, "image/jpeg"
                    )
                    annotated_key = ev_key
                    thumbnails[ev_key] = combined.known_result.annotated_evidence_bytes
                elif yolo_onnx.is_file():
                    try:
                        from ai_model.yolo.onnx_runner import (
                            get_cached_yolo_detector,
                            render_yolo_annotated_jpeg,
                        )

                        y_det = get_cached_yolo_detector(str(yolo_onnx))
                        y_out = y_det.predict(
                            preprocessed.rgb_array,
                            confidence_threshold=settings.YOLO_DEFAULT_CONFIDENCE_THRESHOLD,
                        )
                        if y_out.detections:
                            ann_bytes = render_yolo_annotated_jpeg(
                                preprocessed.rgb_array, y_out.detections
                            )
                            ev_key = build_scoped_object_key(
                                BUCKET_INSPECTION_EVIDENCE,
                                f"{video_id}/{tr.tracking_label}_yolo.jpg",
                            )
                            active_storage.put_bytes(ev_key, ann_bytes, "image/jpeg")
                            annotated_key = ev_key
                            thumbnails[ev_key] = ann_bytes
                    except Exception:
                        pass

                for det in combined.known_result.detections:
                    bbox_dict = det.bbox.model_dump() if det.bbox else None
                    meas = measure_defect_area(
                        image_width=preprocessed.width,
                        image_height=preprocessed.height,
                        bbox=det.bbox,
                        mask_pixel_count=det.mask_pixel_count,
                        product_criteria=product_criteria,
                    )
                    sev = classify_defect_severity(
                        defect_type=det.defect_type,
                        source=DefectSource.KNOWN_MODEL,
                        area_ratio=meas.affected_area_ratio,
                        confidence=det.confidence,
                        anomaly_score=None,
                        critical_defect_types=rules_cfg.critical_defect_types,
                        severity_hint=det.severity_hint,
                    )
                    if det.evidence_image_bytes and annotated_key is None:
                        ev_key = build_scoped_object_key(
                            BUCKET_INSPECTION_EVIDENCE,
                            f"{video_id}/{tr.tracking_label}_yolo.jpg",
                        )
                        active_storage.put_bytes(ev_key, det.evidence_image_bytes, "image/jpeg")
                        annotated_key = ev_key
                        thumbnails[ev_key] = det.evidence_image_bytes

                    scoring_inputs.append(
                        DefectScoringInput(
                            defect_type=det.defect_type,
                            source=DefectSource.KNOWN_MODEL,
                            severity=sev,
                            confidence=det.confidence,
                            anomaly_score=None,
                            bbox=bbox_dict,
                        )
                    )
                    defect_rows.append(
                        Defect(
                            defect_type=det.defect_type,
                            source=DefectSource.KNOWN_MODEL,
                            severity=sev,
                            confidence=det.confidence,
                            anomaly_score=None,
                            bbox=bbox_dict,
                            affected_area_px=meas.affected_area_px,
                            affected_area_mm2=None,
                            evidence_image_storage_key=annotated_key,
                        )
                    )

                max_anom: float | None = None
                if combined.anomaly_result.inference_status == "success":
                    obs = combined.anomaly_result.parameters.get("observed_image_anomaly_score")
                    if isinstance(obs, (int, float)):
                        max_anom = float(obs)
                    if combined.anomaly_result.evidence_heatmap_bytes and heatmap_key is None:
                        hm_key = build_scoped_object_key(
                            BUCKET_INSPECTION_EVIDENCE,
                            f"{video_id}/{tr.tracking_label}_heatmap.png",
                        )
                        active_storage.put_bytes(
                            hm_key, combined.anomaly_result.evidence_heatmap_bytes, "image/png"
                        )
                        heatmap_key = hm_key
                        thumbnails[hm_key] = combined.anomaly_result.evidence_heatmap_bytes

                for anom in combined.anomaly_result.anomalies:
                    max_anom = max(max_anom or 0.0, anom.anomaly_score)
                    bbox_dict = anom.bbox.model_dump() if anom.bbox else None
                    meas = measure_defect_area(
                        image_width=preprocessed.width,
                        image_height=preprocessed.height,
                        bbox=anom.bbox,
                        mask_pixel_count=anom.mask_pixel_count,
                        product_criteria=product_criteria,
                    )
                    sev = classify_defect_severity(
                        defect_type=anom.defect_type,
                        source=DefectSource.ANOMALY_MODEL,
                        area_ratio=meas.affected_area_ratio,
                        confidence=None,
                        anomaly_score=anom.anomaly_score,
                        critical_defect_types=rules_cfg.critical_defect_types,
                    )
                    if anom.heatmap_bytes and heatmap_key is None:
                        hm_key = build_scoped_object_key(
                            BUCKET_INSPECTION_EVIDENCE,
                            f"{video_id}/{tr.tracking_label}_heatmap.png",
                        )
                        active_storage.put_bytes(hm_key, anom.heatmap_bytes, "image/png")
                        heatmap_key = hm_key
                        thumbnails[hm_key] = anom.heatmap_bytes

                    scoring_inputs.append(
                        DefectScoringInput(
                            defect_type=anom.defect_type,
                            source=DefectSource.ANOMALY_MODEL,
                            severity=sev,
                            confidence=None,
                            anomaly_score=anom.anomaly_score,
                            bbox=bbox_dict,
                        )
                    )
                    defect_rows.append(
                        Defect(
                            defect_type=anom.defect_type,
                            source=DefectSource.ANOMALY_MODEL,
                            severity=sev,
                            confidence=None,
                            anomaly_score=anom.anomaly_score,
                            bbox=bbox_dict,
                            affected_area_px=meas.affected_area_px,
                            affected_area_mm2=None,
                            heatmap_storage_key=heatmap_key,
                        )
                    )

                patchcore_ran = combined.anomaly_result.inference_status == "success"
                both_unavailable = (
                    combined.known_result.inference_status != "success"
                    and not patchcore_ran
                )
                # Multi-observation aggregation guard: suppress marginal single-frame outlier across 3+ frames,
                # or route split/high-spike single-frame ambiguity to Uncertain / MANUAL_REVIEW.
                anom_threshold = float(
                    combined.anomaly_result.parameters.get(
                        "anomaly_threshold", settings.PATCHCORE_ANOMALY_THRESHOLD
                    )
                )
                evaluated_obs = [o for o in obs_evals if o["anomaly_score"] is not None]
                anom_obs = [o for o in evaluated_obs if o["is_anomalous"]]
                sorted_obs_scores = sorted(float(o["anomaly_score"]) for o in evaluated_obs)
                median_obs_score = (
                    sorted_obs_scores[len(sorted_obs_scores) // 2] if sorted_obs_scores else None
                )
                outlier_suppressed = (
                    len(evaluated_obs) >= 3
                    and len(anom_obs) == 1
                    and median_obs_score is not None
                    and median_obs_score < anom_threshold
                    and float(anom_obs[0]["anomaly_score"]) < anom_threshold * 1.35
                )
                marginal_single_noise = (
                    not outlier_suppressed
                    and len(evaluated_obs) >= 2
                    and len(anom_obs) == 1
                    and max_anom is not None
                )

                if both_unavailable or not patchcore_ran:
                    if not patchcore_ran and not combined.known_result.detections:
                        quality_score: float | None = None
                        decision = Decision.MANUAL_REVIEW
                        status_label = "Not Evaluated"
                        breakdown: dict[str, Any] = {
                            "status": "NOT_ENOUGH_EVIDENCE",
                            "status_label": status_label,
                            "observation_count": tr.observation_count,
                            "observations_evaluated": obs_evals,
                            "score_semantics": "PatchCore anomaly reference bank unavailable for this profile; numeric quality score withheld.",
                            "reason": "PatchCore anomaly evaluation was unavailable and YOLO26s is pretrained COCO only (not defect-trained).",
                        }
                        top_severity: Severity | None = None
                    else:
                        eval_res = evaluate_quality_decision(
                            defects=scoring_inputs,
                            inference_status=combined.overall_status,
                            rules=rules_cfg,
                            rule_version=rule_version,
                        )
                        quality_score = eval_res.quality_score
                        decision = eval_res.decision
                        status_label = "Anomaly Detected" if defect_rows else "Uncertain"
                        breakdown = dict(eval_res.score_breakdown or {})
                        breakdown.update(
                            {
                                "status_label": status_label,
                                "observation_count": tr.observation_count,
                                "observations_evaluated": obs_evals,
                            }
                        )
                        top_severity = (
                            max((d.severity for d in defect_rows), key=lambda s: s.value)
                            if defect_rows
                            else None
                        )
                else:
                    eval_res = evaluate_quality_decision(
                        defects=scoring_inputs,
                        inference_status=combined.overall_status,
                        rules=rules_cfg,
                        rule_version=rule_version,
                    )
                    quality_score = eval_res.quality_score
                    decision = eval_res.decision
                    if marginal_single_noise:
                        decision = Decision.MANUAL_REVIEW
                        status_label = "Uncertain"
                    elif combined.anomaly_result.anomalies or defect_rows:
                        status_label = "Anomaly Detected"
                    else:
                        status_label = "Normal"
                    if tr.tracking_status != "tracked" and decision == Decision.PASS:
                        decision = Decision.MANUAL_REVIEW
                    breakdown = dict(eval_res.score_breakdown or {})
                    breakdown.update(
                        {
                            "status_label": status_label,
                            "observation_count": tr.observation_count,
                            "observations_evaluated": obs_evals,
                            "anomaly_threshold": anom_threshold,
                            "score_semantics": "PatchCore anomaly_score is an uncalibrated distance score (not a calibrated probability percentage).",
                        }
                    )
                    top_severity = (
                        max((d.severity for d in defect_rows), key=lambda s: s.value)
                        if defect_rows
                        else None
                    )

                if decision == Decision.PASS:
                    passed_cnt += 1
                elif decision == Decision.FAIL:
                    failed_cnt += 1
                else:
                    mr_cnt += 1

                explanation = _build_product_explanation(
                    tracking_label=tr.tracking_label,
                    tracking_status=tr.tracking_status,
                    limitations=tr.limitations,
                    known_status=combined.known_result.inference_status,
                    known_name=combined.known_result.model_name,
                    known_count=len(combined.known_result.detections),
                    anomaly_status=combined.anomaly_result.inference_status,
                    anomaly_score=max_anom,
                    quality_score=quality_score,
                    decision=decision,
                    rule_version=rule_version,
                )

                with session_scope() as db:
                    insp = Inspection(
                        factory_id=factory_id,
                        product_id=product_id,
                        batch_id=batch_id,
                        image_storage_key=crop_key,
                        storage_provider=crop_stored.provider,
                        storage_bucket=crop_stored.bucket,
                        image_metadata={
                            "file_size_bytes": crop_stored.size_bytes,
                            "content_type": "image/jpeg",
                            "video_inspection_id": str(video_id),
                            "tracking_label": tr.tracking_label,
                            "best_timestamp_sec": tr.best_timestamp_sec,
                        },
                        source=InspectionSource.UPLOAD,
                        status=InspectionStatus.COMPLETED,
                        quality_score=quality_score,
                        decision=decision,
                        quality_rule_version=rule_version,
                        score_breakdown=breakdown,
                        completed_at=utc_now(),
                    )
                    db.add(insp)
                    db.flush()

                    for d_row in defect_rows:
                        d_row.inspection_id = insp.id
                        db.add(d_row)

                    db.add(
                        ModelRun(
                            inspection_id=insp.id,
                            model_name=combined.known_result.model_name,
                            model_version=combined.known_result.model_version,
                            inference_status=combined.known_result.inference_status,
                            duration_ms=combined.known_result.duration_ms,
                            parameters=combined.known_result.parameters,
                        )
                    )
                    db.add(
                        ModelRun(
                            inspection_id=insp.id,
                            model_name=combined.anomaly_result.model_name,
                            model_version=combined.anomaly_result.model_version,
                            inference_status=combined.anomaly_result.inference_status,
                            duration_ms=combined.anomaly_result.duration_ms,
                            parameters=combined.anomaly_result.parameters,
                        )
                    )

                    db.add(
                        TrackedProduct(
                            video_inspection_id=video_id,
                            tracking_label=tr.tracking_label,
                            inspection_id=insp.id,
                            first_timestamp_sec=tr.first_timestamp_sec,
                            last_timestamp_sec=tr.last_timestamp_sec,
                            best_frame_index=tr.best_frame_index,
                            best_timestamp_sec=tr.best_timestamp_sec,
                            best_frame_sharpness=tr.best_frame_sharpness,
                            bbox=tr.best_bbox,
                            product_family=product_family,
                            detection_confidence=tr.detection_confidence,
                            tracking_status=tr.tracking_status,
                            crop_storage_key=crop_key,
                            annotated_storage_key=annotated_key,
                            heatmap_storage_key=heatmap_key,
                            quality_score=quality_score,
                            anomaly_score=max_anom,
                            decision=decision,
                            severity=top_severity,
                            explanation=explanation,
                            scoring_breakdown=breakdown,
                            model_info=combined.model_summary,
                        )
                    )

                    vid_row = db.scalar(select(VideoInspection).where(VideoInspection.id == video_id))
                    if vid_row is not None:
                        vid_row.progress_percent = round(40.0 + ((idx + 1) / total_tracks) * 45.0, 1)
            except Exception as prod_exc:
                partial_errors.append(f"{tr.tracking_label}: {_safe_video_error(prod_exc)}")
                logger.exception("Product %s failed during video %s", tr.tracking_label, video_id)

        # Generate final video-level PDF report
        with session_scope() as db:
            vid_row = db.scalar(select(VideoInspection).where(VideoInspection.id == video_id))
            if vid_row is None:
                return
            vid_row.passed_count = passed_cnt
            vid_row.failed_count = failed_cnt
            vid_row.manual_review_count = mr_cnt
            vid_row.status = (
                VideoJobStatus.PARTIALLY_COMPLETED if partial_errors else VideoJobStatus.COMPLETED
            )
            vid_row.completed_at = utc_now()
            vid_row.progress_percent = 95.0
            processing_secs = round(time.perf_counter() - proc_started, 2)
            vid_row.summary_json = {
                "current_stage": "GENERATING_REPORT",
                "sample_fps": sample_fps,
                "total_decoded_frames": proc_out.decoded_frames,
                "sampled_frames": proc_out.sampled_frames,
                "skipped_frames": proc_out.skipped_frames,
                "corrupted_frames": proc_out.corrupted_frames,
                "yolo_detector_active": proc_out.yolo_detector_active,
                "yolo_detections_count": proc_out.yolo_detections_count,
                "total_products_detected": len(proc_out.tracks),
                "passed_count": passed_cnt,
                "failed_count": failed_cnt,
                "manual_review_count": mr_cnt,
                "tracking_failures_count": proc_out.tracking_failures_count,
                "empty_frames": proc_out.empty_frames,
                "blurry_frames": proc_out.blurry_frames,
                "processing_duration_seconds": processing_secs,
                "notes": proc_out.notes + partial_errors,
            }

            products_list = list(
                db.scalars(
                    select(TrackedProduct)
                    .where(TrackedProduct.video_inspection_id == video_id)
                    .order_by(TrackedProduct.tracking_label.asc())
                ).all()
            )
            rep = Report(
                factory_id=factory_id,
                requested_by=vid_row.uploaded_by,
                report_type="video_inspection",
                filters={"video_inspection_id": str(video_id)},
                status="processing",
            )
            db.add(rep)
            db.flush()

            pdf_bytes = build_video_report_pdf(
                report=rep,
                video=vid_row,
                products=products_list,
                thumbnails=thumbnails,
            )
            rep_key = build_scoped_object_key(
                BUCKET_INSPECTION_REPORTS,
                f"{video_id}/video_report.pdf",
            )
            rep_stored = active_storage.put_bytes(rep_key, pdf_bytes, "application/pdf")
            rep.storage_key = rep_key
            rep.storage_provider = rep_stored.provider
            rep.storage_bucket = rep_stored.bucket
            rep.file_size_bytes = rep_stored.size_bytes
            rep.content_type = "application/pdf"
            rep.status = "completed"
            rep.completed_at = utc_now()

            vid_row.report_id = rep.id
            vid_row.progress_percent = 100.0
            done_sum = dict(vid_row.summary_json or {})
            done_sum["current_stage"] = "COMPLETED"
            vid_row.summary_json = done_sum
    except Exception as exc:
        logger.exception("Video inspection job %s failed", video_id)
        with session_scope() as db:
            vid_row = db.scalar(select(VideoInspection).where(VideoInspection.id == video_id))
            if vid_row is not None:
                vid_row.status = VideoJobStatus.FAILED
                vid_row.error_message = _safe_video_error(exc)
                vid_row.completed_at = utc_now()
    finally:
        if tmp_video_path and os.path.exists(tmp_video_path):
            try:
                os.remove(tmp_video_path)
            except OSError:
                pass
