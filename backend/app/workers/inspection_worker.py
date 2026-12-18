"""Retry-safe background worker executing inspection preprocessing, AI orchestration, and scoring."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from typing import Any

from app.core.config import get_settings
from app.core.logging import redact_sensitive
from app.db.base import utc_now
from app.db.session import session_scope
from app.integrations.ai_model.contracts import ProductInferenceContext
from app.integrations.ai_model.measurement import measure_defect_area
from app.integrations.ai_model.orchestrator import get_inference_orchestrator
from app.integrations.ai_model.preprocessing import preprocess_image_bytes
from app.models.enums import DefectSource, InspectionStatus, Severity
from app.models.inspection import Defect, ModelRun
from app.repositories import inspection_repo
from app.services.inspections.severity import classify_defect_severity
from app.services.quality_rules.engine import DefectScoringInput, evaluate_quality_decision
from app.services.quality_rules.service import get_effective_rules_for_product
from app.services.storage import StorageBackend, build_scoped_object_key, get_storage_backend

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class _PreparedDefect:
    defect_type: str
    source: DefectSource
    severity: Severity
    confidence: float | None
    anomaly_score: float | None
    bbox: dict[str, float] | None
    affected_area_px: float | None
    affected_area_ratio: float | None
    affected_area_mm2: float | None
    evidence_storage_key: str | None
    heatmap_storage_key: str | None
    artifact_metadata: dict[str, Any] | None = None


def _safe_error_message(exc: Exception) -> str:
    cls_name = exc.__class__.__name__
    raw = str(exc)
    if "\\" in raw or ":/" in raw or "/" in raw:
        return f"Inspection processing failed ({cls_name})."
    cleaned = redact_sensitive(raw).strip()
    if not cleaned:
        return f"Inspection processing failed ({cls_name})."
    return f"{cls_name}: {cleaned[:240]}"


def process_inspection_job(
    inspection_id: uuid.UUID,
    *,
    storage: StorageBackend | None = None,
) -> None:
    """Execute inspection processing lifecycle (queued -> processing -> completed | failed)."""
    active_storage = storage or get_storage_backend()
    settings = get_settings()

    # Step 1: Claim job cleanly (idempotent if already completed).
    with session_scope() as db:
        inspection = inspection_repo.get_inspection_by_id_for_worker(db, inspection_id)
        if inspection is None:
            logger.warning("Inspection job skipped; record %s not found.", inspection_id)
            return
        if inspection.status == InspectionStatus.COMPLETED and inspection.model_runs:
            logger.info("Inspection %s already completed; skipping duplicate run.", inspection_id)
            return

        inspection.status = InspectionStatus.PROCESSING
        inspection.error_message = None
        image_key = inspection.image_storage_key
        product_id = inspection.product_id
        factory_id = inspection.factory_id
        batch_id = inspection.batch_id
        product_code = inspection.product.product_code
        product_category = inspection.product.category
        product_ref_status = inspection.product.reference_profile_status
        product_criteria = dict(inspection.product.inspection_criteria or {})
        camera_id = inspection.camera_id

    written_artifact_keys: list[str] = []
    try:
        # Step 2: Load image & run AI adapters outside DB transaction locks.
        raw_bytes = active_storage.get_bytes(image_key)
        preprocessed = preprocess_image_bytes(raw_bytes)
        orchestrator = get_inference_orchestrator()
        product_ctx = ProductInferenceContext(
            product_id=product_id,
            product_code=product_code,
            category=product_category,
            inspection_criteria=product_criteria,
            camera_id=camera_id,
        )
        combined = orchestrator.run(
            preprocessed,
            product_id=product_id,
            reference_profile_status=product_ref_status,
            product_context=product_ctx,
            settings=settings,
        )

        # Load rule configuration & evaluate defects.
        with session_scope() as db:
            inspection = inspection_repo.get_inspection_by_id_for_worker(db, inspection_id)
            if inspection is None:
                return
            if inspection.status == InspectionStatus.COMPLETED and inspection.model_runs:
                return

            rule_version, rules_cfg = get_effective_rules_for_product(
                db,
                factory_id=factory_id if factory_id is not None else uuid.UUID(int=0),
                product_criteria=product_criteria,
            )

            prepared: list[_PreparedDefect] = []
            calibration_warnings: list[str] = []
            evidence_bucket = settings.SUPABASE_BUCKET_INSPECTION_EVIDENCE
            now_iso = utc_now().isoformat()

            for det_idx, det in enumerate(combined.known_result.detections):
                measurement = measure_defect_area(
                    image_width=preprocessed.width,
                    image_height=preprocessed.height,
                    bbox=det.bbox,
                    mask_pixel_count=det.mask_pixel_count,
                    product_criteria=product_criteria,
                )
                for w in measurement.warnings:
                    if w not in calibration_warnings:
                        calibration_warnings.append(w)

                severity = classify_defect_severity(
                    defect_type=det.defect_type,
                    source=DefectSource.KNOWN_MODEL,
                    area_ratio=measurement.affected_area_ratio,
                    confidence=det.confidence,
                    anomaly_score=None,
                    critical_defect_types=rules_cfg.critical_defect_types,
                    severity_hint=det.severity_hint,
                )

                ev_key: str | None = None
                artifact_meta: dict[str, Any] = {}
                if det.evidence_image_bytes:
                    suffix_name = "yolo_annotated.jpg" if det_idx == 0 else f"yolo_annotated_{det_idx}.jpg"
                    ev_key = build_scoped_object_key(evidence_bucket, f"{inspection_id}/{suffix_name}")
                    stored_ev = active_storage.put_bytes(
                        ev_key, det.evidence_image_bytes, det.evidence_content_type
                    )
                    written_artifact_keys.append(stored_ev.storage_key)
                    ev_key = stored_ev.storage_key
                    artifact_meta["evidence"] = {
                        "provider": stored_ev.provider,
                        "bucket": stored_ev.bucket,
                        "object_key": stored_ev.object_key,
                        "file_type": "yolo_annotated",
                        "content_type": stored_ev.content_type,
                        "size_bytes": stored_ev.size_bytes,
                        "sha256": stored_ev.sha256,
                        "product_id": str(product_id),
                        "batch_id": str(batch_id) if batch_id is not None else None,
                        "inspection_id": str(inspection_id),
                        "created_at": now_iso,
                    }

                prepared.append(
                    _PreparedDefect(
                        defect_type=det.defect_type,
                        source=DefectSource.KNOWN_MODEL,
                        severity=severity,
                        confidence=round(float(det.confidence), 6),
                        anomaly_score=None,
                        bbox=det.bbox.model_dump(),
                        affected_area_px=measurement.affected_area_px,
                        affected_area_ratio=measurement.affected_area_ratio,
                        affected_area_mm2=measurement.affected_area_mm2,
                        evidence_storage_key=ev_key,
                        heatmap_storage_key=None,
                        artifact_metadata=artifact_meta or None,
                    )
                )

            for anom_idx, anom in enumerate(combined.anomaly_result.anomalies):
                measurement = measure_defect_area(
                    image_width=preprocessed.width,
                    image_height=preprocessed.height,
                    bbox=anom.bbox,
                    mask_pixel_count=anom.mask_pixel_count,
                    product_criteria=product_criteria,
                )
                for w in measurement.warnings:
                    if w not in calibration_warnings:
                        calibration_warnings.append(w)

                severity = classify_defect_severity(
                    defect_type=anom.defect_type,
                    source=DefectSource.ANOMALY_MODEL,
                    area_ratio=measurement.affected_area_ratio,
                    confidence=None,
                    anomaly_score=anom.anomaly_score,
                    critical_defect_types=rules_cfg.critical_defect_types,
                )

                hm_key: str | None = None
                artifact_meta = {}
                if anom.heatmap_bytes:
                    hm_name = (
                        "patchcore_anomaly_map.png"
                        if anom_idx == 0
                        else f"patchcore_anomaly_map_{anom_idx}.png"
                    )
                    hm_key = build_scoped_object_key(evidence_bucket, f"{inspection_id}/{hm_name}")
                    stored_hm = active_storage.put_bytes(
                        hm_key, anom.heatmap_bytes, anom.heatmap_content_type
                    )
                    written_artifact_keys.append(stored_hm.storage_key)
                    hm_key = stored_hm.storage_key
                    artifact_meta["heatmap"] = {
                        "provider": stored_hm.provider,
                        "bucket": stored_hm.bucket,
                        "object_key": stored_hm.object_key,
                        "file_type": "patchcore_anomaly_map",
                        "content_type": stored_hm.content_type,
                        "size_bytes": stored_hm.size_bytes,
                        "sha256": stored_hm.sha256,
                        "product_id": str(product_id),
                        "batch_id": str(batch_id) if batch_id is not None else None,
                        "inspection_id": str(inspection_id),
                        "created_at": now_iso,
                    }

                prepared.append(
                    _PreparedDefect(
                        defect_type=anom.defect_type,
                        source=DefectSource.ANOMALY_MODEL,
                        severity=severity,
                        confidence=None,
                        anomaly_score=round(float(anom.anomaly_score), 6),
                        bbox=anom.bbox.model_dump() if anom.bbox else None,
                        affected_area_px=measurement.affected_area_px,
                        affected_area_ratio=measurement.affected_area_ratio,
                        affected_area_mm2=measurement.affected_area_mm2,
                        evidence_storage_key=None,
                        heatmap_storage_key=hm_key,
                        artifact_metadata=artifact_meta or None,
                    )
                )

            # Also check calibration status honestly even if zero defects were detected.
            if not prepared:
                base_check = measure_defect_area(
                    image_width=preprocessed.width,
                    image_height=preprocessed.height,
                    bbox=None,
                    product_criteria=product_criteria,
                )
                for w in base_check.warnings:
                    if w not in calibration_warnings:
                        calibration_warnings.append(w)

            scoring_inputs = [
                DefectScoringInput(
                    defect_type=item.defect_type,
                    source=item.source,
                    severity=item.severity,
                    confidence=item.confidence,
                    anomaly_score=item.anomaly_score,
                    bbox=item.bbox,
                )
                for item in prepared
            ]
            evaluation = evaluate_quality_decision(
                defects=scoring_inputs,
                inference_status=combined.overall_status,
                rules=rules_cfg,
                rule_version=rule_version,
            )

            # Clean retry: remove stale partial defects/model_runs only if re-running a failed job.
            for old_defect in list(inspection.defects):
                db.delete(old_defect)
            for old_run in list(inspection.model_runs):
                db.delete(old_run)
            db.flush()

            kept_set = set(evaluation.kept_indices)
            for idx, item in enumerate(prepared):
                # Keep all detected defect rows or persisted deduplicated set; record kept items
                # while cleaning unused artifacts for any suppressed duplicates if needed.
                if idx not in kept_set:
                    continue
                db.add(
                    Defect(
                        inspection_id=inspection.id,
                        defect_type=item.defect_type,
                        source=item.source,
                        severity=item.severity,
                        confidence=item.confidence,
                        anomaly_score=item.anomaly_score,
                        bbox=item.bbox,
                        affected_area_px=item.affected_area_px,
                        affected_area_ratio=item.affected_area_ratio,
                        affected_area_mm2=item.affected_area_mm2,
                        evidence_storage_key=item.evidence_storage_key,
                        heatmap_storage_key=item.heatmap_storage_key,
                        artifact_metadata=item.artifact_metadata,
                    )
                )

            known_warnings = list(combined.known_result.warnings)
            for w in calibration_warnings:
                if w not in known_warnings:
                    known_warnings.append(w)

            db.add(
                ModelRun(
                    inspection_id=inspection.id,
                    model_name=combined.known_result.model_name,
                    model_version=combined.known_result.model_version,
                    inference_status=combined.known_result.inference_status,
                    parameters={
                        **combined.known_result.parameters,
                        "model_role": "known_defect",
                        "overall_status": combined.overall_status,
                    },
                    warnings=known_warnings,
                    duration_ms=combined.known_result.duration_ms,
                )
            )
            db.add(
                ModelRun(
                    inspection_id=inspection.id,
                    model_name=combined.anomaly_result.model_name,
                    model_version=combined.anomaly_result.model_version,
                    inference_status=combined.anomaly_result.inference_status,
                    parameters={
                        **combined.anomaly_result.parameters,
                        "model_role": "unknown_anomaly",
                        "overall_status": combined.overall_status,
                    },
                    warnings=list(combined.anomaly_result.warnings),
                    duration_ms=combined.anomaly_result.duration_ms,
                )
            )

            inspection.quality_score = evaluation.quality_score
            inspection.decision = evaluation.decision
            inspection.quality_rule_version = evaluation.quality_rule_version
            inspection.score_breakdown = evaluation.score_breakdown
            inspection.status = InspectionStatus.COMPLETED
            inspection.completed_at = utc_now()
            inspection.error_message = None

    except Exception as exc:
        logger.error("Inspection %s failed: %s", inspection_id, exc.__class__.__name__)
        for artifact_key in written_artifact_keys:
            try:
                active_storage.delete(artifact_key)
            except Exception:
                pass
        with session_scope() as fail_db:
            failed_row = inspection_repo.get_inspection_by_id_for_worker(fail_db, inspection_id)
            if failed_row is not None and failed_row.status != InspectionStatus.COMPLETED:
                failed_row.status = InspectionStatus.FAILED
                failed_row.error_message = _safe_error_message(exc)
                failed_row.completed_at = utc_now()
