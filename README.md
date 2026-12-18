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

## 4. Technology Stack (`PROPOSED`)

> **Note**: All technologies below are **PROPOSED** pending team confirmation and environment verification. See [04_TECH_STACK.md](docs/04_TECH_STACK.md) for alternatives and evaluation criteria.

| Layer | Proposed Options | Owner | Status |
| :--- | :--- | :--- | :--- |
| **AI / ML Integration** | Python, PyTorch, Ultralytics YOLOv8 / Anomalib PatchCore / OpenCV (coordinated by Dev 1; actual model behavior unverified) | Developer 1 (Shoaib Pathan) | `PROPOSED` |
| **Backend & API** | FastAPI (Python) | Developer 1 (Shoaib Pathan) | `PROPOSED` |
| **Database** | PostgreSQL (`16.16` local + Alembic) | Developer 1 (Shoaib Pathan) | `PROPOSED` |
| **Frontend** | React (Vite) + Tailwind CSS, or Next.js | Developer 2 (Frontend) | `PROPOSED` |
| **Reporting** | ReportLab PDF + storage signed download URL (`BACKEND` + `FRONTEND` viewer) | Developer 1 & 2 | `PROPOSED` |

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

> Application code has not been initialized yet; setup commands below reflect the planned setup workflow documented in [16_DEPLOYMENT.md](docs/16_DEPLOYMENT.md).

1. Clone the repository and open `AI-Manufacturing-Inspection/` as your workspace root.
2. Copy `.env.example` to `.env` and fill in local environment variables once finalized.
3. Read [AGENTS.md](AGENTS.md), [PROJECT_STATUS.md](PROJECT_STATUS.md), and [NEXT_TASKS.md](NEXT_TASKS.md).
4. Review role-specific roadmaps:
   - Developer 1 (Shoaib Pathan): [docs/backend/BACKEND_PLAN.md](docs/backend/BACKEND_PLAN.md) & AI/ML reference [docs/ai-ml/AI_ML_PLAN.md](docs/ai-ml/AI_ML_PLAN.md)
   - Developer 2 (Frontend Developer): [docs/frontend/FRONTEND_PLAN.md](docs/frontend/FRONTEND_PLAN.md)

---

## 8. Key Documentation Index

- [01_PROBLEM_STATEMENT.md](docs/01_PROBLEM_STATEMENT.md) — Problem context (PS25) & objectives
- [03_MASTER_PLAN.md](docs/03_MASTER_PLAN.md) — 24-hour hackathon execution roadmap
- [04_TECH_STACK.md](docs/04_TECH_STACK.md) — Proposed technologies & decision criteria
- [05_SYSTEM_ARCHITECTURE.md](docs/05_SYSTEM_ARCHITECTURE.md) — End-to-end architecture & data flow
- [07_TEAM_TASK_TRACKER.md](docs/07_TEAM_TASK_TRACKER.md) — 2-developer task allocation
- [09_API_DOCUMENTATION.md](docs/09_API_DOCUMENTATION.md) — Proposed REST API contracts
- [17_FINAL_DEMO.md](docs/17_FINAL_DEMO.md) — Planned end-to-end demo script
