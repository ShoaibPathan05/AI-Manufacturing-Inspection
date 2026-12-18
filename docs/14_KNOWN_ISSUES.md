# 14 — Known Issues & Blockers

> **Ownership**: Shared (`Developer 1 — Shoaib Pathan` & `Developer 2 — Frontend Developer`)  
> **Purpose**: Track active bugs, integration mismatches, and blockers chronologically with clear owners.

---

## Issue Status Legend
- `OPEN`: Active issue needing investigation or fix
- `IN_PROGRESS`: Actively being resolved
- `RESOLVED`: Fixed and verified
- `WONT_FIX`: Deferred (document workaround)

---

## Active Issues & Blockers

| Issue ID | Title / Description | Area | Severity | Owner | Status | Notes / Workaround |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ISS-001` | Frontend tech stack confirmation (`04_TECH_STACK.md`) & Dev 2 formal API contract approval (`TEAM_APPROVAL_DEV2.md`) remain `PENDING_APPROVAL` | Architecture / Frontend | Medium | Dev 1 (Shoaib) & Dev 2 (Frontend) | `OPEN` | Backend stack implemented & tested; await Dev 2 confirmation & `frontend/` scaffold |
| `ISS-002` | Approved `VisA` (`152 MB / 1.79 GB`) & `BTAD` (`180 MB / 1.14 GB`) local downloads incomplete over slow link; Mendeley `Plastic Shampoo Bottle Dataset.rar` gated by Cloudflare Turnstile (`Cf-Mitigated: challenge`); PyTorch CPU R2 wheel CDN timed out locally (`BE-13`, `BE-14`) | AI/ML Integration | High | Developer 1 (Shoaib) | `OPEN` | `yolo26s.pt` (`20.4 MB`, SHA-256 verified) downloaded; prep scripts (`prepare_approved.py`), `WideResNet50-2` ONNX exporter, & Free Google Colab T4 notebook (`YOLO26s_and_PatchCore_Colab_GPU.ipynb`) verified (`15/15` + `65/65`); resume `btad`/`visa` via `download_approved_datasets.py`, download Mendeley `.rar` via browser (`SHA-256: 530f60...`), or run directly in Colab T4 GPU |
| `ISS-003` | Live Supabase Storage 4-bucket integration (`STORAGE_BACKEND=supabase`) not tested against cloud credentials (`BE-10` cloud check) | Storage / Cloud | Medium | Developer 1 (Shoaib) | `OPEN` | Local multi-bucket signed storage + `0003` PostgreSQL metadata verified (`65/65`); Supabase 4-bucket adapter verified via mocks; `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` empty in `backend/.env` |
| `ISS-004` | Windows Standard Sandbox blocks `socket.socketpair()` & TCP `127.0.0.1:5432`; additionally Windows MAX_PATH (260 chars) blocks deep pytest `tmp_path` + 4-UUID storage keys without `\\?\` prefix | Dev Environment | Low | Developer 1 (Shoaib) | `RESOLVED` | Added `\\?\` extended-path handling in `LocalStorageBackend._fs_path`; run integration/Postgres `pytest` cleanly outside sandbox (`62/62` passed) |

---

## Issue Reporting Template

When logging a new bug or blocker, append a row above and optionally add detailed reproduction steps below:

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
