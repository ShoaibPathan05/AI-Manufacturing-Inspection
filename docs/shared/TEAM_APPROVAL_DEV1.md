# Team Approval Sheet — Developer 1 (Shoaib Pathan)

> **Status**: `PENDING_APPROVAL` (Waiting for actual sign-off from Developer 1 — Shoaib Pathan)  
> **Team Role**: **Developer 1 — Shoaib Pathan** (Backend Development, Architecture & API Decisions, Database & Migrations, AI/ML Integration Coordination, Backend Testing & Integration, Final Backend Implementation Decisions)  
> **Team Model**: **Two-Developer Team** (`Developer 1 — Shoaib Pathan` + `Developer 2 — Frontend Developer`). There is **no Developer 3** and **no separate AI/ML developer**.  
> **Authoritative Sources**: [API_CONTRACT.md](API_CONTRACT.md) (`v1.1-PROPOSED (Rev 2)`) · [OPEN_QUESTIONS_DECISIONS.md](OPEN_QUESTIONS_DECISIONS.md) · [TEAM_APPROVAL_TRACKER.md](TEAM_APPROVAL_TRACKER.md)

---

## 1. Developer 1 Approval Scope & Rules

1. **Backend-Owned Decisions**: As Developer 1, Shoaib Pathan can review and approve the backend-owned design choices, integration boundaries, schemas, and defaults documented below.
2. **Cross-Team API Compatibility**: Decisions `OQ-01` through `OQ-08` and `STG-01` also affect Frontend integration and therefore require **Developer 2 (Frontend Developer)** compatibility approval in [TEAM_APPROVAL_DEV2.md](TEAM_APPROVAL_DEV2.md) before `docs/shared/API_CONTRACT.md` becomes approved.
3. **`REF-01` Ownership Note**: `POST /api/v1/products/{product_id}/reference-images` multipart field `images` requires **Developer 2 (Frontend Developer)** approval (`REF-01`). Shoaib owns the backend storage/transaction implementation contract once Dev 2 approves the field/response contract.
4. **AI/ML Decisions (`OQ-07` & `OQ-08`) — Strict Honesty Rule**:
   - Developer 1 reviews and approves the **proposed backend integration contract** only.
   - **Actual AI/ML model implementation, weights, defect class labels, confidence calibration, latency, and output behavior have NOT been tested or validated** and are explicitly marked **Requires Later Technical Verification** once real `ai-model/` implementations and test images are integrated.

---

## 2. Decisions Requiring Developer 1 Review (`PENDING_APPROVAL`)

| ID | Topic | Proposed Backend Contract / Default | Scope of Dev 1 Sign-Off | Dev 1 Decision (`[ ]` Select) | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `OQ-01` | **Authentication & Session Context** | `AUTH_MODE=demo` default; injectable `CurrentContext` (`factory_id`, `user_id`, `role` via `seed.py`); no `/api/v1/auth/*` routes; extensible for future JWT/Supabase auth; never represent demo mode as production security | Approve backend `CurrentContext` architecture & demo default *(shared with Dev 2)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-02` | **Batch Detail / Update Routes** | Keep `GET /api/v1/batches` and `POST /api/v1/batches` only for MVP; omit `GET/PATCH /api/v1/batches/{batch_id}` unless Frontend confirms they are required | Approve MVP batch route scope *(shared with Dev 2)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-03` | **Production Line, Machine & Camera APIs** | Keep optional nullable `production_line_id` and `camera_id` UUIDs with factory-scoped validation (`404` on invalid ref); defer line/machine/camera CRUD & lookup endpoints post-MVP | Approve nullable UUID handling & route deferral *(shared with Dev 2)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-04` | **Reports Contract** | `POST /api/v1/reports` accepts `report_type` (`inspection` \| `summary`), `inspection_id`, `filters`; persists `reports.filters`; `GET /api/v1/reports/{report_id}` returns signed `download_url`; no report listing route | Approve report schema, signed URL delivery, and no-list scope *(shared with Dev 2)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-05` | **Dashboard Overview Response** | Lock `GET /api/v1/dashboard/overview` `data` keys (`kpis`, `recent_inspections`, `defect_distribution`, `batch_trend`, `line_camera_summary`) with `average_quality_score: null` and empty arrays when DB is empty | Approve backend aggregation schema & empty-DB rules *(shared with Dev 2)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-06` | **Defect Analytics Response** | Query params (`date_from`, `date_to`, `product_id`, `batch_id`, `production_line_id`, `granularity=day\|week`), `summary`, and 5 sections (`defect_trend`, `pass_fail_trend`, `common_categories`, `severity_distribution`, `batch_comparisons`/`line_comparisons`); never synthesize missing data | Approve backend analytics query & response schema *(shared with Dev 2)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-07` | **Quality Rules Schema & Thresholds** | Versioned `QualityRuleVersion.rules` JSONB (`pass_min_score=90.0`, `manual_review_min_score=70.0`, `severity_penalties`, caps, `deduplication_iou_threshold=0.5`, `critical_defect_types`, overrides); backend owns final score & decision | **Backend integration contract only** *(actual model defect labels & threshold behavior require later technical verification; shared with Dev 2)* | `[ ]` Approve Contract / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `OQ-08` | **Dual-Model `model_summary` Contract** | Preserve top-level `model_name`, `model_version`, `inference_status`, `warnings`; add nested `models.known_defect` & `models.unknown_anomaly`; keep YOLO `confidence` and PatchCore `anomaly_score` strictly separate and nullable | **Backend integration contract only** *(actual YOLO/PatchCore outputs & behavior require later technical verification; shared with Dev 2)* | `[ ]` Approve Contract / `[ ]` Changes Needed | `PENDING_APPROVAL` |
| `STG-01` | **Local Signed-Storage Route** | Add `GET /api/v1/storage/{storage_key:path}` with `expires` + HMAC `signature` checks (`403` invalid/expired, `400` bad key, `404` missing), traversal prevention, no path leaks, `StorageDep`, `reset_storage_backend()`, `run_in_threadpool`, rollback cleanup | Approve backend local storage route & transactional cleanup contract *(shared with Dev 2; Supabase live test remains separate)* | `[ ]` Approve / `[ ]` Changes Needed | `PENDING_APPROVAL` |

---

## 3. Informational Backend Alignment Check (`REF-01` Owned by Dev 2)

- `REF-01` (`POST /api/v1/products/{product_id}/reference-images` multipart field `images`, atomic multi-file upload, `400`/`404`/`413`/`422`, `201 Created` payload) requires **Developer 2 (Frontend Developer)** approval in [TEAM_APPROVAL_DEV2.md](TEAM_APPROVAL_DEV2.md).
- Developer 1 confirms backend readiness criteria from [OPEN_QUESTIONS_DECISIONS.md](OPEN_QUESTIONS_DECISIONS.md) Section 3 & Section 5 before starting `BE-08` (`BE-08` remains `NOT_STARTED`).

---

## 4. Developer 1 Technical Verification Reminder (`OQ-07` & `OQ-08`)

- Approving the **backend integration contract** for `OQ-07` and `OQ-08` does **not** certify any AI/ML model behavior.
- The following remain **untested and require later technical verification** during `BE-12`–`BE-16` / AI integration:
  - Actual YOLO class taxonomy and exact values needed in `critical_defect_types`.
  - Real calibration of `manual_review_min_confidence` and PatchCore anomaly score thresholds on representative images.
  - Live execution metrics (`duration_ms`, model versions, heatmap artifacts, partial/unavailable fallbacks) from real `ai-model/` pipelines.

---

## 5. Sign-Off Record (Developer 1)

- **Reviewer**: Shoaib Pathan (Developer 1)
- **Decision Status**: `PENDING_APPROVAL` *(Not yet signed off)*
- **Signed By & Date**: *Pending*
- **Comments / Requested Modifications**: *None recorded yet*
