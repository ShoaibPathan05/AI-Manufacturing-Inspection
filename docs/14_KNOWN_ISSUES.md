# 14 — Known Issues & Blockers

> **Ownership**: Shared (`Developer 1 — Shoaib Pathan` & `Developer 2 — Frontend Developer`)  
> **Purpose**: Track active bugs, integration mismatches, and blockers with clear owners.  
> **Last Updated**: 2026-12-19

---

## Issue Status Legend
- `OPEN`: Active issue needing investigation or action
- `IN_PROGRESS`: Actively being resolved
- `RESOLVED`: Fixed and verified
- `DEFERRED`: Intentionally outside current local-first scope
- `WONT_FIX`: Deferred with documented workaround

---

## Active Issues & Blockers

| Issue ID | Title / Description | Area | Severity | Owner | Status | Notes / Workaround |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ISS-001` | Developer 2 formal contract/API compatibility sign-off (`TEAM_APPROVAL_DEV2.md`) remains `PENDING_APPROVAL`; `frontend/README.md` stale initialization text; live browser E2E/build/frontend tests not executed in this verification | Architecture / Frontend | Medium | Dev 1 (Shoaib) & Dev 2 (Frontend) | `OPEN` | Frontend source present under `frontend/` (React/Vite/TS, API client, Vitest files). Dev 2 should run tests/build/live E2E, update frontend docs, and sign off only after actual verification |
| `ISS-002` | Plastic Shampoo Bottle dataset blocked by Mendeley/Cloudflare browser gate; `bottles_packaging` has `INSUFFICIENT_REFERENCE_DATA` | Dataset / AI Integration | High | Developer 1 (Shoaib) / User | `OPEN` | VisA + BTAD verified locally (`13,361` raw images; `7,556` PatchCore + `926` YOLO prepared). Shampoo archive absent (`0` local images); expected SHA-256 `530f60...`. Download manually in browser and verify checksum; no synthetic substitute |
| `ISS-003` | Live Supabase Storage/auth unverified (`STORAGE_BACKEND=local` active) | Storage / Cloud | Medium | Developer 1 (Shoaib) | `DEFERRED` | Local signed storage + 4-bucket metadata verified; Supabase adapter covered by mocks only. No project/credentials requested; see `FUTURE_SUPABASE_MIGRATION.md` |
| `ISS-004` | Windows MAX_PATH blocked deep pytest `tmp_path` + UUID storage key paths | Dev Environment | Low | Developer 1 (Shoaib) | `RESOLVED` | `LocalStorageBackend._fs_path` applies `\\?\` extended-path handling; backend suite passes `76 passed, 1 warning` |
| `ISS-005` | No defect-specific YOLO checkpoint; pretrained `yolo26s` is COCO-80 general object detector | AI/ML | High | Developer 1 (Shoaib) | `OPEN` | `yolo_defect_ready=false`; CPU sample returned `0` detections. Custom YOLO fine-tuning was not performed; COCO classes never relabeled as defects |
| `ISS-006` | PatchCore banks have mixed/weak metrics and no product family is `READY`; no public READY-profile promotion workflow | AI/ML / Readiness | High | Developer 1 (Shoaib) | `OPEN` | 8 banks approved and CPU-verified, but several have low recall/high FPR. Readiness: `electronic_pcbs=LIMITED`, `plastic_products=PROXY_ONLY`, other 4 `INSUFFICIENT_REFERENCE_DATA`. Public API never promotes reference uploads to `READY` |
| `ISS-007` | Physical camera calibration absent for default products; `affected_area_mm2` stays `null` | AI/ML / Measurement | Medium | Developer 1 (Shoaib) / Product Owner | `OPEN` | Pixel area/ratio and normalized boxes work. Configure verified `calibrated=true` + `mm_per_px` before claiming physical `mm²` |
| `ISS-008` | Backend test suite emits one non-failing `anyio` alias deprecation warning from Starlette `TestClient` | Testing | Low | Developer 1 (Shoaib) | `OPEN` | No assertion failed or skipped (`76 passed, 1 warning in 123.56s`); track dependency upgrade later |

---

## Resolved / Superseded Notes

- Earlier `ISS-002` partial VisA/BTAD downloads and local PyTorch timeout are resolved for local verification: both archives are complete and verified, CPU ONNX runtime works, and 8 approved PatchCore banks exist. Remaining dataset blocker is Plastic Shampoo Bottle only.
- Earlier `ISS-003` `65/65` count is superseded by current `76 passed, 1 warning` and `0006_video_inspection_tables`.

---

## Issue Reporting Template

When logging a new bug or blocker, append a row and include reproduction details:

```markdown
### ISS-XXX — <Short Title>
- **Reported By**: Developer X
- **Component**: AI-Model / Backend / Frontend / Integration
- **Reproduction Steps**:
  1. ...
  2. ...
- **Expected Result**: ...
- **Actual Result**: ...
- **Resolution / Fix**: Pending
```
