"""Reproducible 12-step public-dataset hackathon demonstration runner.

Uses TestClient against PostgreSQL `manufacturing_inspection_test` (never touches
production/dev data by default) and explicit YOLO26s + PatchCore test doubles when real
trained artifacts are absent, keeping demo fixtures strictly labeled as non-real models.
"""

from __future__ import annotations

import io
import json
import os
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))
if str(REPO_ROOT / "ai-model" / "src") not in sys.path:
    sys.path.insert(0, str(REPO_ROOT / "ai-model" / "src"))


def _load_dotenv_if_unset() -> None:
    env_path = BACKEND_ROOT / ".env"
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


def run_twelve_step_demo(*, target_family: str = "electronic_pcbs") -> dict[str, Any]:
    """Execute all 12 hackathon demonstration steps and clean up synthetic test records."""
    _load_dotenv_if_unset()
    os.environ["APP_ENV"] = "test"

    import jwt
    import numpy as np
    from fastapi.testclient import TestClient
    from PIL import Image
    from sqlalchemy import delete
    from sqlalchemy.engine import make_url
    from sqlalchemy.orm import Session

    from ai_model.yolo import YoloBoxDetection, render_yolo_annotated_jpeg
    from app.core.config import get_settings
    from app.db.session import check_database_connectivity, get_engine
    from app.integrations.ai_model.contracts import (
        KnownDefectCandidate,
        KnownDefectRunResult,
        NormalizedBBox,
        UnknownAnomalyCandidate,
        UnknownAnomalyRunResult,
    )
    from app.integrations.ai_model.orchestrator import (
        InferenceOrchestrator,
        set_inference_orchestrator,
    )
    from app.main import create_app
    from app.models.factory import Factory, User
    from app.services.storage import reset_storage_backend

    get_settings.cache_clear()
    settings = get_settings()
    db_name = (make_url(settings.effective_database_url).database or "").lower()
    if "test" not in db_name:
        raise RuntimeError(
            "Refusing to run demo script against non-test database. Set APP_ENV=test and TEST_DATABASE_URL."
        )
    ok, err = check_database_connectivity()
    if not ok:
        raise RuntimeError(f"PostgreSQL test DB unavailable: {err}")

    factory_id = uuid.uuid4()
    user_id = uuid.uuid4()
    with Session(get_engine()) as session:
        session.add(Factory(id=factory_id, name=f"Public Demo Plant {factory_id.hex[:6]}", settings={}))
        session.add(
            User(
                id=user_id,
                factory_id=factory_id,
                name="Hackathon Operator",
                email=f"demo-{user_id.hex[:6]}@demo.local",
                role="admin",
            )
        )
        session.commit()

    token = jwt.encode(
        {
            "sub": str(user_id),
            "factory_id": str(factory_id),
            "role": "admin",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        settings.SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    headers = {"Authorization": f"Bearer {token}"}

    app = create_app()
    try:
        with TestClient(app) as client:
            # 1. Product family selection
            fam_resp = client.get("/api/v1/product-families", headers=headers)
            assert fam_resp.status_code == 200
            families = fam_resp.json()["data"]["families"]
            selected_fam = next(f for f in families if f["family_id"] == target_family)

            # 2. Sample selection (public dataset on disk OR labeled synthetic fixture)
            samples_resp = client.get(
                "/api/v1/demo/samples",
                params={"product_family": target_family},
                headers=headers,
            )
            assert samples_resp.status_code == 200
            samples = samples_resp.json()["data"]["samples"]
            normal_sample = next(s for s in samples if s["condition"] == "normal")
            defect_sample = next(s for s in samples if s["condition"] == "defective")

            normal_img = client.get(normal_sample["image_url"], headers=headers).content
            defect_img = client.get(defect_sample["image_url"], headers=headers).content
            rgb_arr = np.array(Image.open(io.BytesIO(defect_img)).convert("RGB"))

            # 3. Create product & upload reference image + inspection image
            prod_resp = client.post(
                "/api/v1/products",
                headers=headers,
                json={
                    "product_code": f"DEMO-{target_family.upper()}-{factory_id.hex[:4]}",
                    "name": f"Demo {selected_fam['display_name']}",
                    "category": target_family,
                },
            )
            assert prod_resp.status_code == 201
            product_id = prod_resp.json()["data"]["product_id"]

            ref_resp = client.post(
                f"/api/v1/products/{product_id}/reference-images",
                headers=headers,
                data={"mark_ready": "true"},
                files=[("images", (normal_sample["filename"], normal_img, normal_sample["mime_type"]))],
            )
            assert ref_resp.status_code == 201

            # 4 & 5. Explicit demo test doubles producing real bbox JPEG + heatmap PNG bytes
            annotated_jpeg = render_yolo_annotated_jpeg(
                rgb_arr,
                [
                    YoloBoxDetection(
                        class_id=0,
                        defect_type=defect_sample.get("expected_defect_hint") or "solder_defect",
                        confidence=0.89,
                        x=0.25,
                        y=0.25,
                        width=0.45,
                        height=0.42,
                    )
                ],
            )
            hm_buf = io.BytesIO()
            Image.new("RGBA", (64, 64), color=(235, 64, 52, 220)).save(hm_buf, format="PNG")
            heatmap_png = hm_buf.getvalue()

            class _DemoYolo26Double:
                def predict(self, image, *, product_id, confidence_threshold):
                    return KnownDefectRunResult(
                        model_name="YOLO26s",
                        model_version="yolo26s-demo-fixture-double",
                        inference_status="success",
                        detections=[
                            KnownDefectCandidate(
                                defect_type=defect_sample.get("expected_defect_hint") or "solder_defect",
                                confidence=0.89,
                                bbox=NormalizedBBox(x=0.25, y=0.25, width=0.45, height=0.42),
                                evidence_image_bytes=annotated_jpeg,
                                evidence_content_type="image/jpeg",
                            )
                        ],
                        duration_ms=9.5,
                        warnings=["DEMO FIXTURE TEST DOUBLE — NOT A TRAINED MODEL"],
                    )

            class _DemoPatchCoreDouble:
                def predict(self, image, *, product_id, reference_profile_status, anomaly_threshold):
                    return UnknownAnomalyRunResult(
                        model_name="PatchCore",
                        model_version="patchcore-demo-fixture-double",
                        inference_status="success",
                        anomalies=[
                            UnknownAnomalyCandidate(
                                anomaly_score=0.78,
                                bbox=NormalizedBBox(x=0.35, y=0.35, width=0.30, height=0.25),
                                heatmap_bytes=heatmap_png,
                            )
                        ],
                        duration_ms=14.2,
                        warnings=["DEMO FIXTURE TEST DOUBLE — NOT A TRAINED MODEL"],
                    )

            set_inference_orchestrator(
                InferenceOrchestrator(
                    known_detector=_DemoYolo26Double(),
                    anomaly_detector=_DemoPatchCoreDouble(),
                )
            )

            insp_create = client.post(
                "/api/v1/inspections",
                headers=headers,
                data={"product_id": product_id, "source": "upload"},
                files={"image": (defect_sample["filename"], defect_img, defect_sample["mime_type"])},
            )
            assert insp_create.status_code == 202
            inspection_id = insp_create.json()["data"]["inspection_id"]

            # 6, 7, 8, 9. Combined quality decision, bbox JPEG URL, heatmap PNG URL, DB persistence
            detail = client.get(f"/api/v1/inspections/{inspection_id}", headers=headers).json()["data"]
            assert detail["status"] == "completed"
            known_d = next(d for d in detail["defects"] if d["source"] == "known_model")
            anom_d = next(d for d in detail["defects"] if d["source"] == "anomaly_model")
            ev_resp = client.get(known_d["evidence_image_url"])
            hm_resp = client.get(anom_d["heatmap_url"])
            assert ev_resp.status_code == 200 and ev_resp.content[:2] == b"\xff\xd8"
            assert hm_resp.status_code == 200 and hm_resp.content[:4] == b"\x89PNG"

            # 10. PDF report generation & signed download
            rep_create = client.post(
                "/api/v1/reports",
                headers=headers,
                json={"report_type": "inspection", "inspection_id": inspection_id},
            )
            assert rep_create.status_code == 202
            report_id = rep_create.json()["data"]["report_id"]
            rep_detail = client.get(f"/api/v1/reports/{report_id}", headers=headers).json()["data"]
            assert rep_detail["status"] == "completed"
            pdf_resp = client.get(rep_detail["download_url"])
            assert pdf_resp.status_code == 200 and pdf_resp.content.startswith(b"%PDF-")

            # 11. Inspection history
            hist = client.get("/api/v1/inspections", headers=headers).json()
            assert hist["meta"]["pagination"]["total"] >= 1

            # 12. Human review
            rev_resp = client.post(
                f"/api/v1/inspections/{inspection_id}/review",
                headers=headers,
                json={
                    "action": "confirm_defect",
                    "defect_id": known_d["defect_id"],
                    "reason": "Demo verification review confirmed synthetic fixture defect.",
                },
            )
            assert rev_resp.status_code == 200
            revs = client.get(f"/api/v1/inspections/{inspection_id}/reviews", headers=headers).json()["data"]
            assert len(revs) == 1

            return {
                "product_families_count": len(families),
                "selected_family": target_family,
                "sample_origin": defect_sample["sample_origin"],
                "is_real_dataset": defect_sample["is_real_dataset"],
                "inspection_id": inspection_id,
                "decision": detail["decision"],
                "quality_score": detail["quality_score"],
                "yolo_evidence_bytes": len(ev_resp.content),
                "patchcore_heatmap_bytes": len(hm_resp.content),
                "pdf_bytes": len(pdf_resp.content),
                "review_count": len(revs),
            }
    finally:
        set_inference_orchestrator(None)
        reset_storage_backend()
        with Session(get_engine()) as session:
            session.execute(delete(Factory).where(Factory.id == factory_id))
            session.commit()


if __name__ == "__main__":
    summary = run_twelve_step_demo()
    print(json.dumps(summary, indent=2))
