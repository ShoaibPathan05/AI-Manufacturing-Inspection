# 03 — 24-Hour Hackathon Master Plan

> **Ownership**: Shared (`PROJECT_STATUS.md` & `NEXT_TASKS.md` stay synced with this plan)  
> **Team**: 3 Developers (Developer 1: AI/ML & CV, Developer 2: Backend & DB, Developer 3: Frontend)

---

## 1. Timeline Overview (24 Hours)

| Phase | Time Window | Focus | Lead Owner(s) |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Completed | Project structure & documentation foundation | All (Setup Complete) |
| **Phase 1** | Hours 0–2 | Initial planning, tech stack lock-in, API/JSON contract freeze | All 3 Developers |
| **Phase 2** | Hours 2–4 | Environment setup & repository scaffolding | All 3 Developers |
| **Phase 3** | Hours 4–12 | Parallel core build: AI Model, Backend/DB, Frontend UI | Dev 1, Dev 2, Dev 3 |
| **Phase 4** | Hours 12–16 | AI ↔ Backend ↔ Frontend integration & scoring calibration | All 3 Developers |
| **Phase 5** | Hours 16–20 | Inspection reports, history filtering, UI polish, error handling | Dev 2 & Dev 3 (Dev 1 tuning) |
| **Phase 6** | Hours 20–22 | Comprehensive testing, edge cases, bug fixing | All 3 Developers |
| **Phase 7** | Hours 22–24 | Final demo environment check, sample test set prep, rehearsal | All 3 Developers |

---

## 2. Detailed Phase Breakdown

### 1. Initial Planning (Hours 0–2)
- Review `04_TECH_STACK.md` and finalize exact frameworks, Python/Node versions, and database engine.
- Developer 1 identifies candidate datasets (`docs/ai-ml/DATASET_RESEARCH.md`) and confirms realistic defect classes.
- All 3 developers freeze the inspection request/response JSON contract (`docs/09_API_DOCUMENTATION.md` and `docs/backend/API_INTEGRATION.md`) so frontend and backend can build against mocks immediately.

### 2. Environment Setup (Hours 2–4)
- **Developer 1**: Set up Python virtual environment inside `ai-model/`, verify GPU/CPU availability, download selected dataset/sample images, test baseline pretrained model loading.
- **Developer 2**: Initialize backend framework inside `backend/`, configure `.env`, initialize database schema (`Products`, `Inspections`, `DefectResults`, `InspectionReports`), verify `/health` endpoint.
- **Developer 3**: Initialize frontend project inside `frontend/`, configure routing and API client base URL, build base layout shell.

### 3. Parallel Core Development (Hours 4–12)
- **AI/ML Development (Developer 1)**:
  - Implement image preprocessing pipeline (resize, color normalization, validation).
  - Train/fine-tune or adapt pretrained defect detection model for scratches, cracks, dents, holes, and other surface defects.
  - Expose a clean Python inference function returning bounding boxes (`[x1, y1, x2, y2]` or normalized coords), class labels, confidence scores, and optional annotated image path.
- **Backend Development (Developer 2)**:
  - Build image upload endpoint with file validation and safe storage.
  - Implement Quality Score (`0–100`) and `PASS`/`FAIL` decision engine (starting with a mock AI adapter before Dev 1 plugs in real inference).
  - Build CRUD endpoints for inspection history and report generation.
- **Frontend Development (Developer 3)**:
  - Build Dashboard, Image Upload dropzone, and Browser Camera Capture component.
  - Build Inspection Results screen with bounding-box overlay canvas/SVG, quality score display, and PASS/FAIL status badge.
  - Build Inspection History table and Report Viewer page using mocked API payloads first.

### 4. Integration (Hours 12–16)
- Replace mock AI adapter in Backend with Developer 1's live `ai-model/` inference pipeline.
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
