# 04 — Technology Stack (`PROPOSED`)

> **IMPORTANT**: No application code or package manifests exist in the workspace yet. All technologies listed below are **`PROPOSED`** recommendations designed for a 24-hour 3-developer hackathon. The team must explicitly confirm final selections before initializing `ai-model/`, `backend/`, and `frontend/`.

---

## 1. Workspace Dependency Inspection

- **Inspection Date**: 2026-12-18
- **Findings**: Fresh project workspace; no existing `package.json`, `requirements.txt`, `pyproject.toml`, or framework lockfiles present.
- **Decision Status**: `PROPOSED` across all layers.

---

## 2. Technology Options by Layer

### A. AI / ML & Computer Vision (`Developer 1`) — `PROPOSED`
| Option | Strengths | Trade-offs | Recommendation |
| :--- | :--- | :--- | :--- |
| **Python + PyTorch + Ultralytics YOLOv8** | Fast inference, built-in bounding boxes + class labels + confidence scores, easy export, strong transfer learning | Needs labeled bounding-box dataset or fine-tuning | `PROPOSED (Primary)` |
| **OpenCV + Classical CV + Pretrained Classifier/Anomaly Model (e.g., Anomalib / ResNet)** | Works with image-level labels or defect-free-only training (MVTec-style) | Weak/noisy bounding-box localization compared to object detectors | `PROPOSED (Fallback / Hybrid)` |
| **Roboflow Inference / Pretrained Surface Defect Weights** | Very fast hackathon ramp-up if a matching public manufacturing defect model exists | Dependent on public model class alignment and license | `PROPOSED (Accelerator)` |

### B. Backend & REST API (`Developer 2`) — `PROPOSED`
| Option | Strengths | Trade-offs | Recommendation |
| :--- | :--- | :--- | :--- |
| **FastAPI (Python)** | Native Python integration with PyTorch/OpenCV (no separate AI microservice required unless desired), automatic OpenAPI/Swagger docs, fast async/file upload support | Requires strict request validation schemas | `PROPOSED (Primary)` |
| **Flask (Python)** | Minimal boilerplate, familiar to many teams | Manual OpenAPI docs and validation setup | `PROPOSED (Alternative)` |
| **Node.js (Express) + Python AI Microservice** | Familiar JS backend | Adds inter-service HTTP overhead and deployment complexity for a 24h hackathon | `Not Recommended for 24h MVP` |

### C. Database (`Developer 2`) — `PROPOSED`
| Option | Strengths | Trade-offs | Recommendation |
| :--- | :--- | :--- | :--- |
| **SQLite + SQLAlchemy (or SQLModel)** | Zero setup, file-based, fast local persistence, easy schema migration | Single-writer concurrency (sufficient for hackathon demo) | `PROPOSED (Primary MVP)` |
| **PostgreSQL** | Production-grade concurrency and JSONB support | Requires local DB server or Docker setup | `PROPOSED (Optional Upgrade)` |

### D. Image Processing (`Developer 1` & `Developer 2`) — `PROPOSED`
- **Pillow (PIL)** & **OpenCV (`cv2`)**: Image decoding, resizing, format conversion, bounding-box annotation rendering, and EXIF orientation handling.
- **NumPy**: Array manipulation between OpenCV and model tensors.

### E. Frontend Web Application (`Developer 3`) — `PROPOSED`
| Option | Strengths | Trade-offs | Recommendation |
| :--- | :--- | :--- | :--- |
| **React (Vite) + TypeScript/JavaScript + Tailwind CSS** | Fast HMR, clean component model, easy HTML5 Canvas/SVG bounding-box overlays, `navigator.mediaDevices.getUserMedia` camera access | Requires separate dev server during local dev (proxied to backend) | `PROPOSED (Primary)` |
| **Next.js** | Built-in routing and SSR | SSR unnecessary for a local inspection dashboard; extra complexity | `PROPOSED (Alternative)` |

### F. Inspection Report Generation (`Developer 2` & `Developer 3`) — `PROPOSED`
- **Structured JSON + Printable HTML View** (Frontend print-to-PDF) as fast MVP baseline.
- **ReportLab** or **WeasyPrint** (Python backend) for direct downloadable PDF generation (`P1`).

### G. Deployment (`All Developers`) — `PROPOSED`
- **Local Hackathon Demo Setup**: Backend (FastAPI via Uvicorn on `:8000`) + Frontend (Vite dev/preview on `:5173`) on one demo laptop.
- **Containerized / Cloud (`P2` / Optional)**: Docker Compose, Render/Railway (Backend) + Vercel/Netlify (Frontend), keeping model size and RAM limits in mind.

---

## 3. Decision Sign-Off Checklist (Pending)

- [ ] **Developer 1** confirms Python version, PyTorch/YOLOv8 vs. hybrid CV choice, and CPU/GPU target.
- [ ] **Developer 2** confirms FastAPI vs. Flask, SQLite vs. PostgreSQL, and report format.
- [ ] **Developer 3** confirms React (Vite) + Tailwind CSS (JS vs. TS) and charting/icon libraries.
