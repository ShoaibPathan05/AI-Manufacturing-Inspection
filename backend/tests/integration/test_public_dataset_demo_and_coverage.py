"""PostgreSQL-backed tests for 6-family public dataset coverage, demo sample labeling, and 12-step demo."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import check_database_connectivity
from app.main import create_app
from scripts.run_public_demo_e2e import run_twelve_step_demo


@pytest.mark.postgres
def test_product_families_and_demo_samples_endpoints() -> None:
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")

    settings = get_settings()
    if "test" not in (settings.effective_database_url or "").lower():
        pytest.fail("Refusing PostgreSQL test outside test database.")

    app = create_app()
    with TestClient(app) as client:
        fam_resp = client.get("/api/v1/product-families")
        assert fam_resp.status_code == 200
        body = fam_resp.json()["data"]
        assert body["policy"] == "PUBLIC_DATASETS_ONLY_DEMO"
        assert body["yolo_target_arch"] == "yolo26s"
        families = {f["family_id"]: f for f in body["families"]}
        assert set(families.keys()) == {
            "metal_components",
            "automotive_parts",
            "plastic_products",
            "electronic_pcbs",
            "textile_fabric",
            "bottles_packaging",
        }
        # Real verified local datasets are counted live from disk manifests.
        assert families["electronic_pcbs"]["local_image_count"] == 5240
        assert families["electronic_pcbs"]["local_normal_image_count"] > 0
        assert families["electronic_pcbs"]["local_defective_image_count"] > 0
        assert (
            families["electronic_pcbs"]["coverage_status"]
            == "REAL_DATASET_PRESENT_PENDING_TRAINING"
        )
        assert (
            "patchcore-visa-pcb1-top-down:v1.0.0"
            in families["electronic_pcbs"]["approved_patchcore_models"]
        )
        assert families["plastic_products"]["local_image_count"] == 3242
        assert families["plastic_products"]["local_normal_image_count"] > 0
        assert families["plastic_products"]["local_defective_image_count"] > 0
        assert families["plastic_products"]["coverage_status"] == "PROXY_ONLY"
        for f in families.values():
            # No defect-specific YOLO model is trained/approved yet.
            assert f["approved_yolo_models"] == []
        for fam_id in ("metal_components", "automotive_parts", "textile_fabric", "bottles_packaging"):
            assert families[fam_id]["local_image_count"] == 0
            assert families[fam_id]["approved_patchcore_models"] == []

        # Sample catalog must distinguish synthetic fixtures cleanly from real dataset images
        samples_resp = client.get("/api/v1/demo/samples")
        assert samples_resp.status_code == 200
        s_data = samples_resp.json()["data"]
        assert len(s_data["samples"]) == 12
        for sample in s_data["samples"]:
            assert sample["sample_origin"] == "synthetic_demo_fixture"
            assert sample["is_real_dataset"] is False

        # Family filter & image bytes check
        pcb_resp = client.get("/api/v1/demo/samples", params={"product_family": "electronic_pcbs"})
        assert pcb_resp.status_code == 200
        pcb_samples = pcb_resp.json()["data"]["samples"]
        assert len(pcb_samples) == 2
        img_resp = client.get(pcb_samples[0]["image_url"])
        assert img_resp.status_code == 200
        assert img_resp.headers["content-type"] == "image/png"
        assert img_resp.content[:4] == b"\x89PNG"

        # Invalid family & path-traversal style sample_id rejection
        assert client.get("/api/v1/demo/samples", params={"product_family": "unknown_x"}).status_code == 422
        assert client.get("/api/v1/demo/samples/..secret../image").status_code == 404


@pytest.mark.postgres
def test_twelve_step_public_demo_e2e() -> None:
    ok, err = check_database_connectivity()
    if not ok:
        pytest.skip(f"BLOCKED: PostgreSQL test server unavailable ({err})")

    summary = run_twelve_step_demo(target_family="electronic_pcbs")
    assert summary["product_families_count"] == 6
    assert summary["sample_origin"] == "synthetic_demo_fixture"
    assert summary["is_real_dataset"] is False
    assert summary["decision"] in {"PASS", "FAIL", "MANUAL_REVIEW"}
    assert summary["yolo_evidence_bytes"] > 100
    assert summary["patchcore_heatmap_bytes"] > 100
    assert summary["pdf_bytes"] > 500
    assert summary["review_count"] == 1
