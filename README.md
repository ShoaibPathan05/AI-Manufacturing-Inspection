# AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System

> **Problem Statement**: PS25  
> **Project Type**: 24-Hour College Hackathon Project  
> **Team**: 2 Developers (`Developer 1 — Shoaib Pathan`: Backend, Database & AI/ML Integration Coordination; `Developer 2 — Frontend Developer`: Frontend UI & API Integration; no Developer 3)

---

## 1. Introduction

Manual visual quality inspection on manufacturing lines is slow, subjective, and prone to human fatigue—especially when detecting subtle surface flaws such as hairline cracks, micro-scratches, dents, and pinholes.

This project delivers an **AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System**: a web application acting as a smart quality inspector that analyzes product images, detects and localizes manufacturing defects, classifies defect types, calculates a 0–100 product quality score, determines a `PASS` or `FAIL` verdict, and produces structured inspection reports.

---

## 2. Problem Statement (PS25) & Proposed Solution

- **Problem**: Traditional manual inspection struggles with consistency, throughput, and small-defect recall, leading to defective goods slipping through or excessive manufacturing wastage.
- **Proposed Solution**: A full-stack web application backed by a Computer Vision defect detection pipeline where operators can:
  1. Upload product images from disk.
  2. Capture product images directly using a connected camera/webcam.
  3. Trigger AI-powered Computer Vision analysis.
  4. Detect manufacturing defects and highlight defect locations (bounding boxes / overlays) on the product image.
  5. Classify detected defects (Scratches, Cracks, Dents, Holes, and other surface defects—subject to final dataset/model selection).
  6. Compute an objective Quality Score (`0–100`).
  7. Assign an automated `PASS` or `FAIL` decision.
  8. Generate, view, and review automated inspection reports and inspection history.

---

## 3. Main Features

- **Dual Image Acquisition**: File upload and live browser camera capture.
- **AI Defect Detection & Localization**: Visual annotations highlighting exact defect regions on inspected images.
- **Defect Classification**: Categorization across target manufacturing surface defect classes.
- **Automated Quality Scoring & Verdict**: Deterministic 0–100 quality score and `PASS`/`FAIL` status based on detected severity, count, and confidence.
- **Inspection History & Reporting**: Persistent inspection log and downloadable/viewable inspection reports.

See [06_FEATURES.md](docs/06_FEATURES.md) for the complete breakdown of MVP, Important, and Optional features.

---

## 4. Technology Stack (Verified Local Implementation)

> **Note**: Earlier `PROPOSED` comparisons were superseded by local implementation and verification. Setup steps are in [docs/LOCAL_SETUP_GUIDE.md](docs/LOCAL_SETUP_GUIDE.md). Live Supabase remains deferred/disabled.

| Layer | Implemented Stack | Owner | Status |
| :--- | :--- | :--- | :--- |
| **AI / ML Integration** | Python `3.11.9`, ONNX Runtime `1.22.1` CPU, `WideResNet50-2` layer2+3 ONNX + PatchCore NPZ banks; pretrained `yolo26s.pt`/`.onnx` (COCO-80, not a defect model) | Developer 1 (Shoaib Pathan) | `VERIFIED_LOCAL_CPU` (8 approved PatchCore banks; no defect YOLO; no `READY` family) |
| **Backend & API** | FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, Uvicorn | Developer 1 (Shoaib Pathan) | `VERIFIED_LOCAL` (`76 passed, 1 warning in 123.56s`; OpenAPI `53` paths / `167` schemas) |
| **Database** | PostgreSQL `16.16` local dev + test DBs; Alembic head `0006_video_inspection_tables` | Developer 1 (Shoaib Pathan) | `VERIFIED_LOCAL` (`31` application tables + `alembic_version`) |
| **Storage / Reporting** | Local filesystem storage with signed URLs; ReportLab PDF (`%PDF-`) | Developer 1 (Shoaib Pathan) | `VERIFIED_LOCAL`; Supabase adapter deferred/unverified live |
| **Frontend** | React + Vite + TypeScript source with API integration and Vitest test files present under `frontend/` | Developer 2 (Frontend Developer) | `SOURCE_PRESENT`; live browser E2E, frontend tests, and build were not executed in this verification |

---

## 5. Project Structure

```text
AI-Manufacturing-Inspection/
├── AGENTS.md                   # AI coding agent manual & ownership rules
├── README.md                   # Project entry point (this file)
├── PROJECT_STATUS.md           # Current status dashboard
├── NEXT_TASKS.md               # Prioritized P0 / P1 / P2 task queue
├── CHANGELOG.md                # Chronological change log
├── .gitignore                  # Git ignore rules
├── .env.example                # Environment variable template
├── docs/                       # Comprehensive architecture & planning docs
│   ├── 01_PROBLEM_STATEMENT.md ... 17_FINAL_DEMO.md
│   ├── ai-ml/                  # AI/ML model & verification reference docs (Dev 1 coordination)
│   ├── backend/                # Developer 1 (Shoaib Pathan) backend docs
│   └── frontend/               # Developer 2 (Frontend Developer) docs
├── ai-model/                   # AI/ML model & CV inference module (Dev 1 integration coordination)
├── backend/                    # REST API, DB & report service (Developer 1 — Shoaib Pathan)
├── frontend/                   # Web dashboard & inspection UI (Developer 2 — Frontend Developer)
├── tests/                      # AI, Backend, and Frontend test suites
├── assets/                     # Sample images, architecture diagrams, screenshots
├── datasets/                   # Dataset references & local metadata
└── reports/                    # Generated inspection reports storage
```

---

## 6. Team Roles (2 Developers)

| Developer | Role | Core Responsibilities |
| :--- | :--- | :--- |
| **Developer 1** | **Shoaib Pathan (Backend, Architecture & AI/ML Integration Lead)** | Entire backend development, backend architecture and API decisions, database and migrations, AI/ML integration coordination, backend testing and integration, final backend implementation decisions. *(There is no separate third AI/ML developer.)* |
| **Developer 2** | **Frontend Developer** | Entire frontend development, frontend architecture and UI, API integration, dashboard and frontend workflows, frontend compatibility approval for API contracts. |

---

## 7. Development Setup Instructions

> Application code is implemented locally in `backend/` and `ai-model/`, and frontend source is present in `frontend/`. Follow [docs/LOCAL_SETUP_GUIDE.md](docs/LOCAL_SETUP_GUIDE.md) for exact verified setup commands. Historical deployment options are in [docs/16_DEPLOYMENT.md](docs/16_DEPLOYMENT.md).

1. Clone the repository and open `AI-Manufacturing-Inspection/` as your workspace root.
2. Configure local `backend/.env` from `backend/.env.example` (never commit `.env`), start PostgreSQL, and run `alembic upgrade head`.
3. Install backend `backend/requirements.txt` and set up `ai-model/.venv` per the local setup guide.
4. Read [AGENTS.md](AGENTS.md), [PROJECT_STATUS.md](PROJECT_STATUS.md), and [NEXT_TASKS.md](NEXT_TASKS.md).
5. Review role-specific roadmaps:
   - Developer 1 (Shoaib Pathan): [docs/backend/BACKEND_PLAN.md](docs/backend/BACKEND_PLAN.md) & [docs/ML_MODEL_DOCUMENTATION.md](docs/ML_MODEL_DOCUMENTATION.md)
   - Developer 2 (Frontend Developer): [docs/frontend/FRONTEND_PLAN.md](docs/frontend/FRONTEND_PLAN.md)

---

## 8. Key Documentation Index

- [01_PROBLEM_STATEMENT.md](docs/01_PROBLEM_STATEMENT.md) — Problem context (PS25) & objectives
- [03_MASTER_PLAN.md](docs/03_MASTER_PLAN.md) — 24-hour hackathon execution roadmap
- [04_TECH_STACK.md](docs/04_TECH_STACK.md) — Proposed technologies & decision criteria
- [05_SYSTEM_ARCHITECTURE.md](docs/05_SYSTEM_ARCHITECTURE.md) — End-to-end architecture & data flow
- [07_TEAM_TASK_TRACKER.md](docs/07_TEAM_TASK_TRACKER.md) — 2-developer task allocation
- [09_API_DOCUMENTATION.md](docs/09_API_DOCUMENTATION.md) — Proposed REST API contracts
- [17_FINAL_DEMO.md](docs/17_FINAL_DEMO.md) — Demo planning notes
- [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) — Verified local demo runbook and honest evidence boundaries
- [docs/ML_MODEL_DOCUMENTATION.md](docs/ML_MODEL_DOCUMENTATION.md) — Approved CPU model artifacts, metrics, and readiness
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md) — Observed test results and evidence
- [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) — Active limitations and non-claims
