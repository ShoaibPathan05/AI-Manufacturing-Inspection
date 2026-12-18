# Team Approval Tracker (Two-Developer Team)

> **Overall Contract Approval Status**: `PENDING_APPROVAL` *(No proposed MVP decision is approved yet; do not treat any item below as locked until required sign-offs are recorded.)*  
> **Team Structure (Corrected 2026-12-18)**:  
> - **Developer 1 — Shoaib Pathan**: Entire backend development, backend architecture & API decisions, DB & migrations, AI/ML integration coordination, backend testing & integration, final backend implementation decisions.  
> - **Developer 2 — Frontend Developer**: Entire frontend development, frontend architecture & UI, API integration, dashboard & workflows, frontend compatibility approval for API contracts.  
> - **Important**: There is **NO third developer (no Developer 3)** and **NO separate AI/ML developer**.  
> **Related Docs**: [API_CONTRACT.md](API_CONTRACT.md) · [OPEN_QUESTIONS_DECISIONS.md](OPEN_QUESTIONS_DECISIONS.md) · [TEAM_APPROVAL_DEV1.md](TEAM_APPROVAL_DEV1.md) · [TEAM_APPROVAL_DEV2.md](TEAM_APPROVAL_DEV2.md)

---

## 1. Corrected Decision Ownership & Approval Matrix

| ID | Decision Summary | Required Approvers | Dev 1 (Shoaib) Status | Dev 2 (Frontend) Status | Combined Approval Status | Later AI/ML Technical Verification Required? | Blocked Phase(s) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `OQ-01` | `AUTH_MODE=demo` default + injectable `CurrentContext` + no `/api/v1/auth/*` routes | **Dev 1 (Shoaib) + Dev 2 (Frontend)** | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | No | `BE-22` (soft dep for `BE-08`) |
| `OQ-02` | Keep `GET/POST /api/v1/batches` only; defer `{batch_id}` detail/patch routes | **Dev 1 (Shoaib) + Dev 2 (Frontend)** | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | No | `BE-09` |
| `OQ-03` | Optional nullable `production_line_id` & `camera_id` UUIDs; defer line/machine/camera CRUD/lookup APIs | **Dev 1 (Shoaib) + Dev 2 (Frontend)** | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | No | Post-MVP (`BE-09`, `BE-11` optional FKs) |
| `OQ-04` | Reports `report_type` + `inspection_id`/`filters` + signed `download_url`; no listing route | **Dev 1 (Shoaib) + Dev 2 (Frontend)** | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | No | `BE-21` |
| `OQ-05` | `GET /api/v1/dashboard/overview` proposed JSON keys & null/empty rules | **Dev 1 (Shoaib) + Dev 2 (Frontend)** | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | No | `BE-20` |
| `OQ-06` | `GET /api/v1/analytics/defects` query parameters & 5 period/comparison sections | **Dev 1 (Shoaib) + Dev 2 (Frontend)** | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | No | `BE-20` |
| `OQ-07` | `/settings/quality-rules` configurable `rules` JSONB schema & demo defaults (`90`/`70`) | **Dev 1 (Shoaib) + Dev 2 (Frontend)** *(Dev 1 approves backend integration contract)* | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | **Yes — UNVERIFIED** *(actual class labels & threshold behavior require later technical verification)* | `BE-16` |
| `OQ-08` | Dual-model `model_summary` (`models.known_defect` + `models.unknown_anomaly`; distinct metrics) | **Dev 1 (Shoaib) + Dev 2 (Frontend)** *(Dev 1 approves backend integration contract)* | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | **Yes — UNVERIFIED** *(actual YOLO/PatchCore outputs & latency require later technical verification)* | `BE-12`–`BE-14` (`BE-11`) |
| `REF-01` | `POST /api/v1/products/{product_id}/reference-images` multipart field `images` & `201 Created` shape | **Dev 2 (Frontend)** | *N/A (Backend implements once Dev 2 approves)* | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | No | `BE-08` |
| `STG-01` | Local signed-storage route `GET /api/v1/storage/{storage_key:path}` (`expires`, `signature`) | **Dev 1 (Shoaib) + Dev 2 (Frontend)** | `PENDING_APPROVAL` | `PENDING_APPROVAL` | **`PENDING_APPROVAL`** | No | `BE-10` wiring, `BE-08` |

### Non-Decision Reference Items (Recorded in `API_CONTRACT.md`)

| ID | Topic | Current Status | Notes |
| :--- | :--- | :--- | :--- |
| `OQ-09` | Optional AI Copilot Scope | `DEFERRED_STRETCH` | Out of MVP; not in `/api/v1` catalogue. |
| `OQ-10` | Backend Test Directory Convention | `RESOLVED_FOR_BACKEND` | Uses `backend/tests/{unit,integration,ml}`; preserves `tests/backend-tests/`. |

---

## 2. Backend Implementation vs Formal Team Approval Status

- **Backend Execution Status (`2026-12-18`)**: Developer 1 (Shoaib Pathan) has implemented the complete backend MVP baseline (`BE-08`–`BE-22`) against the `v1.1-PROPOSED (Rev 2)` contract (`60/60` pytest tests passing against PostgreSQL `16.16` `manufacturing_inspection_test`; `backend/openapi.json` exported).
- **Formal Sign-Off Status**: Developer 2 (Frontend Developer) compatibility sign-off in [TEAM_APPROVAL_DEV2.md](TEAM_APPROVAL_DEV2.md) remains **`PENDING_APPROVAL`** (not fabricated). Compatible backend additions (`DELETE /api/v1/products/{product_id}` for unused profiles and `GET /api/v1/inspections/{inspection_id}/reviews`) are also documented in [../backend/API_INTEGRATION.md](../backend/API_INTEGRATION.md) for Dev 2 review.
- **External Technical Verification**: Live `ai-model/` weights/outputs (`OQ-07`, `OQ-08`) and live Supabase Storage remain unverified externally.

---

## 3. Team Ownership Correction Log

- **Legacy Naming (Superseded)**: Earlier repository templates assumed a 3-developer split (`Developer 1` AI/ML, `Developer 2` Backend/DB, `Developer 3` Frontend).
- **Corrected Two-Developer Naming (Active 2026-12-18)**:
  - Old `Developer 2` (Backend) → **Developer 1 — Shoaib Pathan** (also owns AI/ML integration coordination and final backend decisions).
  - Old `Developer 3` (Frontend) → **Developer 2 — Frontend Developer**.
  - Old `Developer 1` (separate AI/ML Developer) → **Removed** (no third developer exists; no `TEAM_APPROVAL_DEV3.md` is used). Model integration contracts (`OQ-07`, `OQ-08`) are reviewed/approved by Shoaib as backend integration contracts, with real model behavior left explicitly unverified until later technical testing.
