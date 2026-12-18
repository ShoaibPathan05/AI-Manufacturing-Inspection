# 16 — Setup & Deployment Guide (`PROPOSED`)

> **Ownership**: Shared (`Developer 1 — Shoaib Pathan` & `Developer 2 — Frontend Developer`)  
> **Status**: `PROPOSED` instructions (will be updated with exact verified commands once `ai-model/`, `backend/`, and `frontend/` are scaffolded)

---

## 1. Prerequisites (`PROPOSED`)

- **Python**: `3.10+` or `3.11+` (for AI/ML & Backend)
- **Node.js**: `18+` or `20+` and `npm` / `pnpm` (for Frontend)
- **Git**: Installed and configured
- **Webcam** (optional for live camera capture demo; image upload works without hardware)

---

## 2. Environment Variables

1. Copy `.env.example` to `.env` in the repository root (`AI-Manufacturing-Inspection/.env`).
2. Review and configure key variables:
   - `BACKEND_PORT` (default `8000`)
   - `CORS_ORIGINS` (frontend local URL, e.g., `http://localhost:5173`)
   - `DATABASE_URL` (default `sqlite:///./inspection.db`)
   - `MODEL_PATH` (path to trained/pretrained weights in `ai-model/`)
   - `MODEL_CONFIDENCE_THRESHOLD` (default `0.25`)
   - `PASS_SCORE_THRESHOLD` (default `75`)
   - `VITE_API_BASE_URL` (default `http://localhost:8000/api`)
3. **Never commit `.env`**.

---

## 3. AI Model Integration Setup (`Developer 1 — Shoaib Pathan` — `PROPOSED`, `Requires Verification`)

```powershell
# Example planned workflow once ai-model/ is initialized:
cd ai-model
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# Place or download verified model weights into ai-model/weights/
```

---

## 4. Backend Startup (`Developer 1 — Shoaib Pathan` — `PROPOSED`)

```powershell
# Example planned workflow once backend/ is initialized (FastAPI option):
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

---

## 5. Frontend Startup (`Developer 2 — Frontend Developer` — `PROPOSED`)

```powershell
# Example planned workflow once frontend/ is initialized (Vite React option):
cd frontend
npm install
npm run dev
```

---

## 6. Deployment Options (`PROPOSED`)

1. **Hackathon Demo Mode (Recommended for 24h Reliability)**:
   - Run Backend + AI Model locally on demo machine (`localhost:8000`) and Frontend (`localhost:5173`) to guarantee zero network latency, fast model inference, and reliable camera access (`localhost` is treated as a secure context by browsers for `getUserMedia`).
2. **Cloud Deployment (`P2` Optional)**:
   - Note: Browser `getUserMedia` camera capture requires **HTTPS** on non-localhost origins.
   - Backend + AI Model can be containerized via `Dockerfile` (ensure sufficient RAM for PyTorch/YOLO weights) and Frontend deployed as static assets.
