# Model Artifact Management & Feedback Re-Training Lifecycle

> **Owner**: Developer 1 — Shoaib Pathan  

---

## 1. Immutable Versioning & Checksum Integrity

- Model binaries (`best.pt`, `best.onnx`, `memory_bank.npz`, Anomalib exports) live inside immutable version directories (`ai-model/weights/<family>/<version>/` and `ai-model/patchcore_artifacts/<profile>/<version>/`).
- Approved releases require an immutable manifest in `ai-model/manifests/` verified at load time by `compute_sha256()`.
- Cloud-trained artifacts from Google Colab / Kaggle must transfer `(artifact + training_config.yaml + class_mapping.json + evaluation_report.json + manifest.json)` and pass `approve_manifest()` checksum checks locally.

## 2. Human-in-the-Loop Feedback Policy (`src/ai_model/feedback.py`)

- Operator/Supervisor corrections (`POST /api/v1/inspections/{id}/review`) append immutable rows to `inspection_reviews` and `feedback_dataset_items` (`included_in_training=false`), queryable via `GET /api/v1/feedback-dataset`.
- Reviews **never** mutate raw AI predictions or trigger automatic online retraining/deployment.
- Reviewed records are curated into versioned snapshots (`curate_feedback_snapshot()`), merged offline into an updated dataset version, re-trained, and re-evaluated on held-out test sets before manual promotion.
