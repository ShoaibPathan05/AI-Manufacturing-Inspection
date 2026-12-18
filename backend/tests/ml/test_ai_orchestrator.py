"""AI/ML orchestrator and honest unavailable-state tests (using explicit test doubles)."""

from __future__ import annotations

import io
import uuid
from pathlib import Path

import pytest
from PIL import Image
from pydantic import ValidationError

from app.core.config import Settings
from app.integrations.ai_model.anomaly import FileSystemPatchCoreAdapter
from app.integrations.ai_model.contracts import (
    KnownDefectCandidate,
    KnownDefectRunResult,
    NormalizedBBox,
    UnknownAnomalyCandidate,
    UnknownAnomalyRunResult,
)
from app.integrations.ai_model.known_defects import FileSystemYOLOAdapter
from app.integrations.ai_model.orchestrator import InferenceOrchestrator
from app.integrations.ai_model.preprocessing import preprocess_image_bytes
from app.models.enums import ReferenceProfileStatus


def _sample_preprocessed():
    buf = io.BytesIO()
    Image.new("RGB", (64, 48), color=(30, 60, 90)).save(buf, format="PNG")
    return preprocess_image_bytes(buf.getvalue())


def test_filesystem_adapters_report_unavailable_without_fake_predictions(tmp_path: Path) -> None:
    settings = Settings(
        _env_file=None,
        APP_ENV="test",
        DATABASE_URL="postgresql+psycopg2://u:p@localhost:5432/db",
        SECRET_KEY="test-secret-key-at-least-32-chars",
        YOLO_MODEL_PATH=tmp_path / "missing_best.pt",
        PATCHCORE_ARTIFACTS_DIR=tmp_path / "missing_patchcore",
    )
    orchestrator = InferenceOrchestrator(
        known_detector=FileSystemYOLOAdapter(settings=settings),
        anomaly_detector=FileSystemPatchCoreAdapter(settings=settings),
    )
    result = orchestrator.run(
        _sample_preprocessed(),
        product_id=uuid.uuid4(),
        reference_profile_status=ReferenceProfileStatus.NOT_READY,
        settings=settings,
    )
    assert result.overall_status == "unavailable"
    assert result.known_result.inference_status == "unavailable"
    assert result.known_result.detections == []
    assert result.anomaly_result.inference_status == "unavailable"
    assert result.anomaly_result.anomalies == []
    assert result.model_summary["models"]["known_defect"]["model_version"] is None
    assert result.model_summary["models"]["unknown_anomaly"]["model_version"] is None


def test_orchestrator_separates_dual_model_outputs_with_test_doubles() -> None:
    class _FakeYOLO:
        def predict(self, image, *, product_id, confidence_threshold):
            return KnownDefectRunResult(
                model_name="YOLOv8",
                model_version="yolo-test-double-v1",
                inference_status="success",
                detections=[
                    KnownDefectCandidate(
                        defect_type="scratch",
                        confidence=0.91,
                        bbox=NormalizedBBox(x=0.1, y=0.2, width=0.25, height=0.15),
                    )
                ],
                duration_ms=12.4,
            )

    class _FakePatchCore:
        def predict(self, image, *, product_id, reference_profile_status, anomaly_threshold):
            return UnknownAnomalyRunResult(
                model_name="PatchCore",
                model_version="patchcore-test-double-v1",
                inference_status="success",
                anomalies=[
                    UnknownAnomalyCandidate(
                        anomaly_score=0.78,
                        bbox=NormalizedBBox(x=0.5, y=0.5, width=0.2, height=0.2),
                    )
                ],
                duration_ms=18.2,
            )

    orchestrator = InferenceOrchestrator(
        known_detector=_FakeYOLO(),
        anomaly_detector=_FakePatchCore(),
    )
    res = orchestrator.run(
        _sample_preprocessed(),
        product_id=uuid.uuid4(),
        reference_profile_status=ReferenceProfileStatus.READY,
    )
    assert res.overall_status == "success"
    assert res.model_summary["inference_status"] == "success"
    assert res.model_summary["models"]["known_defect"]["model_version"] == "yolo-test-double-v1"
    assert res.model_summary["models"]["unknown_anomaly"]["model_version"] == "patchcore-test-double-v1"
    assert res.known_result.detections[0].confidence == pytest.approx(0.91)
    assert res.anomaly_result.anomalies[0].anomaly_score == pytest.approx(0.78)
    assert res.anomaly_result.anomalies[0].defect_type == "Unknown anomaly"


def test_orchestrator_isolates_crashing_adapter_as_partial() -> None:
    class _BrokenYOLO:
        def predict(self, image, *, product_id, confidence_threshold):
            raise RuntimeError("CUDA out of memory")

    class _HealthyPatchCore:
        def predict(self, image, *, product_id, reference_profile_status, anomaly_threshold):
            return UnknownAnomalyRunResult(
                model_name="PatchCore",
                model_version="pc-ok",
                inference_status="success",
                anomalies=[],
                duration_ms=9.0,
            )

    orchestrator = InferenceOrchestrator(
        known_detector=_BrokenYOLO(),
        anomaly_detector=_HealthyPatchCore(),
    )
    res = orchestrator.run(
        _sample_preprocessed(),
        product_id=uuid.uuid4(),
        reference_profile_status=ReferenceProfileStatus.READY,
    )
    assert res.overall_status == "partial"
    assert res.known_result.inference_status == "failed"
    assert res.anomaly_result.inference_status == "success"
    assert any("failed" in w.lower() for w in res.combined_warnings)


def test_normalized_bbox_rejects_out_of_bounds_coordinates() -> None:
    with pytest.raises(ValidationError):
        NormalizedBBox(x=0.8, y=0.1, width=0.5, height=0.2)
    with pytest.raises(ValidationError):
        NormalizedBBox(x=-0.1, y=0.1, width=0.2, height=0.2)
