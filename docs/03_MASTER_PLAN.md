# 03 — 24-Hour Hackathon Master Plan

> **Ownership**: Shared (`PROJECT_STATUS.md` & `NEXT_TASKS.md` stay synced with this plan)  
> **Team**: **2 Developers Only** (**Developer 1 — Shoaib Pathan**: Backend, DB, Architecture/API & AI/ML Integration Coordination; **Developer 2 — Frontend Developer**: Frontend UI, API Integration & Compatibility). *(Corrected from legacy 3-developer template; no Developer 3 or separate third AI/ML developer exists.)*

---

## 1. Timeline Overview (24 Hours)

| Phase | Time Window | Focus | Lead Owner(s) |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Completed | Project structure & documentation foundation | All (Setup Complete) |
| **Phase 1** | Hours 0–2 | Initial planning, tech stack lock-in, API/JSON contract freeze | Dev 1 (Shoaib) & Dev 2 (Frontend) |
| **Phase 2** | Hours 2–4 | Environment setup & repository scaffolding | Dev 1 (Shoaib) & Dev 2 (Frontend) |
| **Phase 3** | Hours 4–12 | Core build: Backend/DB/AI-ML integration (Dev 1) & Frontend UI (Dev 2) | Dev 1 (Shoaib) & Dev 2 (Frontend) |
| **Phase 4** | Hours 12–16 | AI ↔ Backend ↔ Frontend integration & technical verification | Dev 1 (Shoaib) & Dev 2 (Frontend) |
| **Phase 5** | Hours 16–20 | Inspection reports, history filtering, UI polish, error handling | Dev 1 (Shoaib) & Dev 2 (Frontend) |
| **Phase 6** | Hours 20–22 | Comprehensive testing, edge cases, bug fixing | Dev 1 (Shoaib) & Dev 2 (Frontend) |
| **Phase 7** | Hours 22–24 | Final demo environment check, sample test set prep, rehearsal | Dev 1 (Shoaib) & Dev 2 (Frontend) |

---

## 2. Detailed Phase Breakdown

### 1. Initial Planning (Hours 0–2)
- Review `04_TECH_STACK.md` and finalize exact frameworks, Python/Node versions, and database engine.
- Developer 1 (Shoaib — AI/ML coordination) evaluates candidate datasets (`docs/ai-ml/DATASET_RESEARCH.md`) and plans realistic defect classes (subject to later technical verification).
- Both developers (`Dev 1 — Shoaib` & `Dev 2 — Frontend`) review and approve `docs/shared/API_CONTRACT.md` (`v1.1-PROPOSED (Rev 2)`) and `docs/shared/TEAM_APPROVAL_TRACKER.md`.

### 2. Environment Setup (Hours 2–4)
- **Developer 1 (Shoaib Pathan — Backend & AI/ML Integration)**: Configure backend inside `backend/`, PostgreSQL schema/migrations, `/health`, and AI integration environment in `ai-model/`.
- **Developer 2 (Frontend Developer)**: Initialize frontend project inside `frontend/`, configure routing and API client base URL, build base layout shell.

### 3. Parallel Core Development (Hours 4–12)
- **AI/ML Integration Development (Developer 1 — Shoaib Pathan)**:
  - Build/integrate image preprocessing pipeline and defect detection/anomaly models in `ai-model/` (requiring later technical verification).
  - Expose clean Python inference adapters returning normalized bounding boxes, class labels, confidence/anomaly scores, and heatmap/annotation paths.
- **Backend Development (Developer 1 — Shoaib Pathan)**:
  - Build image upload endpoint with file validation and safe storage.
  - Implement Quality Score (`0–100`) and `PASS`/`FAIL`/`MANUAL_REVIEW` decision engine.
  - Build CRUD endpoints for products, batches, inspection history, reviews, and report generation.
- **Frontend Development (Developer 2 — Frontend Developer)**:
  - Build Dashboard, Image Upload dropzone, and Browser Camera Capture component.
  - Build Inspection Results screen with bounding-box overlay canvas/SVG, quality score display, and status badge.
  - Build Inspection History table and Report Viewer page using the agreed API contract.

### 4. Integration (Hours 12–16)
- Connect Backend AI adapters with verified `ai-model/` inference pipelines.
- Connect Frontend API calls to live Backend endpoints (resolve CORS, multipart upload formatting, image URL serving).
- Verify bounding-box coordinate alignment between AI output and Frontend image rendering.

### 5. Feature Completion & Polish (Hours 16–20)
- Finalize automated inspection report generation (HTML/JSON/PDF) and download/print support.
- Refine quality score penalty weights and confidence thresholds using real sample images.
- Add loading states, invalid-file warnings, and camera permission fallback messages.

### 6. Testing (Hours 20–22)
- Execute all checklists in `docs/13_TESTING.md`:
  - AI inference on clean vs. defective samples.
  - Backend API validation, scoring edge cases, DB persistence.
  - Frontend upload, camera capture, bounding box scaling on mobile/desktop.
  - End-to-end flow verification.
- Log and resolve critical bugs in `docs/14_KNOWN_ISSUES.md`.

### 7. Final Demo Preparation (Hours 22–24)
- Curate reliable sample images (clear PASS examples and clear FAIL examples across defect classes) in `assets/images/` or test folder.
- Rehearse the exact 9-step technical demo workflow in `docs/17_FINAL_DEMO.md`.
- Freeze `main` branch 30 minutes before judging; keep fallback local server instructions ready.
