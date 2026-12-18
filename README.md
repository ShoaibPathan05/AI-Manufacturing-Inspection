# AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System

> **Problem Statement**: PS25  
> **Project Type**: 24-Hour College Hackathon Project  
> **Team**: 3 Developers (AI/ML & CV, Backend & Database, Frontend)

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
| **AI / ML & CV** | Python, PyTorch, Ultralytics YOLOv8 / OpenCV / Roboflow pretrained models | Developer 1 | `PROPOSED` |
| **Backend & API** | FastAPI (Python) or Flask (Python) | Developer 2 | `PROPOSED` |
| **Database** | SQLite (rapid hackathon MVP) or PostgreSQL | Developer 2 | `PROPOSED` |
| **Frontend** | React (Vite) + Tailwind CSS, or Next.js | Developer 3 | `PROPOSED` |
| **Reporting** | HTML/JSON/PDF report generator (e.g., ReportLab / WeasyPrint / React print view) | Developer 2 & 3 | `PROPOSED` |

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
│   ├── ai-ml/                  # Developer 1 documentation
│   ├── backend/                # Developer 2 documentation
│   └── frontend/               # Developer 3 documentation
├── ai-model/                   # AI/ML model & CV inference module (Developer 1)
├── backend/                    # REST API, DB & report service (Developer 2)
├── frontend/                   # Web dashboard & inspection UI (Developer 3)
├── tests/                      # AI, Backend, and Frontend test suites
├── assets/                     # Sample images, architecture diagrams, screenshots
├── datasets/                   # Dataset references & local metadata
└── reports/                    # Generated inspection reports storage
```

---

## 6. Team Roles (3 Developers)

| Developer | Role | Core Responsibilities |
| :--- | :--- | :--- |
| **Developer 1** | **Backend Developer 1 (AI/ML & Computer Vision)** | Dataset research/selection, preprocessing, defect detection, localization, classification, model training/pretrained integration, inference module, model evaluation. |
| **Developer 2** | **Backend Developer 2 (Backend & Database)** | Backend architecture, REST APIs, database schema, upload handling, AI inference integration, quality scoring logic, PASS/FAIL rules, history & report generation, backend tests. |
| **Developer 3** | **Frontend Developer** | Web app UI, dashboard, image upload, camera capture, processing states, defect visualization overlays, quality score & PASS/FAIL display, history, report viewer, responsive UI, frontend tests. |

---

## 7. Development Setup Instructions

> Application code has not been initialized yet; setup commands below reflect the planned setup workflow documented in [16_DEPLOYMENT.md](docs/16_DEPLOYMENT.md).

1. Clone the repository and open `AI-Manufacturing-Inspection/` as your workspace root.
2. Copy `.env.example` to `.env` and fill in local environment variables once finalized.
3. Read [AGENTS.md](AGENTS.md), [PROJECT_STATUS.md](PROJECT_STATUS.md), and [NEXT_TASKS.md](NEXT_TASKS.md).
4. Review role-specific roadmaps:
   - Developer 1: [docs/ai-ml/AI_ML_PLAN.md](docs/ai-ml/AI_ML_PLAN.md)
   - Developer 2: [docs/backend/BACKEND_PLAN.md](docs/backend/BACKEND_PLAN.md)
   - Developer 3: [docs/frontend/FRONTEND_PLAN.md](docs/frontend/FRONTEND_PLAN.md)

---

## 8. Key Documentation Index

- [01_PROBLEM_STATEMENT.md](docs/01_PROBLEM_STATEMENT.md) — Problem context (PS25) & objectives
- [03_MASTER_PLAN.md](docs/03_MASTER_PLAN.md) — 24-hour hackathon execution roadmap
- [04_TECH_STACK.md](docs/04_TECH_STACK.md) — Proposed technologies & decision criteria
- [05_SYSTEM_ARCHITECTURE.md](docs/05_SYSTEM_ARCHITECTURE.md) — End-to-end architecture & data flow
- [07_TEAM_TASK_TRACKER.md](docs/07_TEAM_TASK_TRACKER.md) — 3-developer task allocation
- [09_API_DOCUMENTATION.md](docs/09_API_DOCUMENTATION.md) — Proposed REST API contracts
- [17_FINAL_DEMO.md](docs/17_FINAL_DEMO.md) — Planned end-to-end demo script
