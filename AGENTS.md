# AGENTS.md — AI Coding Agent Instruction Manual

> **Project**: AI-Based Intelligent Manufacturing Defect Detection and Quality Inspection System (Problem Statement: PS25)  
> **Context**: 24-Hour College Hackathon | **Team Size**: Exactly 3 Developers

---

## 1. Mandatory Pre-Task Reading Protocol

Every AI coding agent (and developer) working on this repository **MUST** read the following files before making any changes:

1. `AGENTS.md` (this file)
2. `PROJECT_STATUS.md`
3. `NEXT_TASKS.md`
4. Role-specific documentation for the assigned developer (`docs/ai-ml/`, `docs/backend/`, or `docs/frontend/`)
5. Relevant shared architecture/contract docs (`docs/05_SYSTEM_ARCHITECTURE.md`, `docs/09_API_DOCUMENTATION.md`)

---

## 2. Project Overview

We are building a web-based smart quality inspection system for manufacturing industries (PS25). Users can upload product images or capture them via a camera, run AI-powered computer vision inspection to detect and localize surface defects (scratches, cracks, dents, holes, and other surface defects), classify defects, compute a 0–100 product quality score, assign a `PASS` or `FAIL` status, and generate/view automated inspection reports.

---

## 3. Team Structure & Strict Ownership Boundaries

Our team consists of **exactly three developers** across engineering and product delivery only.

| Role | Title | Primary Code Ownership | Primary Documentation Ownership |
| :--- | :--- | :--- | :--- |
| **Developer 1** | Backend Developer 1 (AI/ML & Computer Vision) | `ai-model/`, `datasets/`, `tests/ai-tests/` | `docs/ai-ml/*`, `docs/10_AI_ML_MODEL_PLAN.md`, `docs/11_DEFECT_CLASSIFICATION.md` |
| **Developer 2** | Backend Developer 2 (Backend & Database) | `backend/`, `reports/`, `tests/backend-tests/` | `docs/backend/*`, `docs/08_DATABASE_DESIGN.md`, `docs/09_API_DOCUMENTATION.md` |
| **Developer 3** | Frontend Developer | `frontend/`, `tests/frontend-tests/` | `docs/frontend/*`, `docs/12_UI_UX_PLAN.md` |

### Shared Documentation Files

The following files are **shared** across all three developers:
- `PROJECT_STATUS.md`
- `NEXT_TASKS.md`
- `CHANGELOG.md`
- `docs/03_MASTER_PLAN.md`
- `docs/05_SYSTEM_ARCHITECTURE.md`
- `docs/07_TEAM_TASK_TRACKER.md`
- `docs/15_HACKATHON_LOG.md`

### Ownership & Collaboration Rules

1. **Stay within assigned boundaries**: Each developer/agent should primarily edit their assigned code and documentation directories.
2. **Never overwrite shared files**: Append or make targeted updates to shared files; do not replace sections authored by other developers.
3. **Avoid simultaneous edits**: Coordinate before editing shared Markdown files or API contract files (`docs/09_API_DOCUMENTATION.md`, `docs/backend/API_INTEGRATION.md`).
4. **Coordinate contracts first**: All three developers must align on request/response payloads, defect label schemas, image formats, and quality scoring rules before hardcoding integrations.
5. **Preserve compatibility**: Never break existing interfaces consumed by another developer's module without updating the contract doc and notifying the team.

---

## 4. Repository Folder Structure

```text
AI-Manufacturing-Inspection/
├── AGENTS.md                   # AI agent rules and team conventions
├── README.md                   # Project overview & setup guide
├── PROJECT_STATUS.md           # Live progress dashboard
├── NEXT_TASKS.md               # Prioritized P0/P1/P2 backlog
├── CHANGELOG.md                # Chronological record of changes
├── .gitignore                  # Git ignore rules
├── .env.example                # Environment variable template
├── docs/                       # Core & role-specific documentation
│   ├── 01_PROBLEM_STATEMENT.md ... 17_FINAL_DEMO.md
│   ├── ai-ml/                  # Developer 1 docs
│   ├── backend/                # Developer 2 docs
│   └── frontend/               # Developer 3 docs
├── ai-model/                   # Developer 1: CV/ML inference, preprocessing, models
├── backend/                    # Developer 2: REST API, DB, scoring, report generation
├── frontend/                   # Developer 3: Web UI, dashboard, camera/upload, results
├── tests/                      # Automated & manual test suites
│   ├── ai-tests/
│   ├── backend-tests/
│   └── frontend-tests/
├── assets/                     # Images, diagrams, screenshots
├── datasets/                   # Dataset references, sample images, metadata
└── reports/                    # Generated inspection report output directory
```

---

## 5. Coding Standards & File Editing Rules

1. **Inspect before editing**: Always read existing source files and directory contents before creating or modifying files.
2. **Avoid duplicate files**: Reuse existing modules, utilities, and docs rather than creating parallel copies.
3. **Preserve working code**: Never delete or overwrite existing working code unless explicitly required for a verified fix or feature.
4. **Keep functions modular**: Write small, single-purpose functions with clear input/output contracts and meaningful error handling.
5. **Document the non-obvious**: Add concise docstrings and comments explaining *why* (thresholds, scoring formulas, coordinate formats), not *what*.
6. **Respect `PROPOSED` markers**: Technology choices, database schemas, and API specs marked `PROPOSED` must be confirmed by the team before implementation locks them in.

---

## 6. Git Collaboration Rules

1. **Branching**: Work on role/feature branches (e.g., `feat/ai-inference`, `feat/backend-api`, `feat/frontend-ui`) rather than pushing untested changes directly to `main`.
2. **Small, atomic commits**: Commit logical units with clear prefixes (`docs:`, `feat(ai):`, `feat(backend):`, `feat(frontend):`, `fix:`, `test:`).
3. **Pull before pushing**: Rebase or merge `main` frequently to catch integration mismatches early.
4. **Never commit secrets or heavy binaries**: Do not commit `.env`, API keys, large datasets, or multi-hundred-MB model weights without `.gitignore` / LFS planning.

---

## 7. Testing & Honesty Rules

1. **Never fabricate results**: Never invent model accuracy, dataset statistics, test passes, or completion percentages.
2. **Run before claiming**: Never claim a test, endpoint, or model inference passed unless you actually executed it after your latest edit and observed it pass.
3. **Scope transparency**: State clearly whether a test used mock data, sample images, or full end-to-end integration.
4. **Keep `docs/13_TESTING.md` and `docs/14_KNOWN_ISSUES.md` current**: Log every verified test run and any discovered bug or blocker.

---

## 8. Documentation Update Rules

After completing any meaningful unit of work:
1. Update your role-specific progress file (`MODEL_PROGRESS.md`, `BACKEND_PROGRESS.md`, or `FRONTEND_PROGRESS.md`).
2. Update `PROJECT_STATUS.md`, `NEXT_TASKS.md`, `docs/07_TEAM_TASK_TRACKER.md`, and `CHANGELOG.md`.
3. Log significant milestones or blockers in `docs/15_HACKATHON_LOG.md`.
4. Only record **actual implemented status**—clearly distinguish `[PLANNED]`, `[PROPOSED]`, `[IN PROGRESS]`, and `[IMPLEMENTED]`.

---

## 9. Security Rules

1. **No hardcoded secrets**: Never store API keys, database passwords, or tokens in code or Markdown files. Use `.env` (gitignored) and document keys in `.env.example`.
2. **Validate uploads**: Restrict uploaded files to safe image MIME types/extensions and enforce size limits on the backend.
3. **Sanitize paths and inputs**: Prevent path traversal when saving uploaded images or generated reports.

---

## 10. Mandatory Task Completion Reporting Format

After completing every task, every AI agent **MUST** report in the following exact structure:

```markdown
### Task Completion Report
- **Task Completed**: <Concise description>
- **Files Created**: <List of created file paths or "None">
- **Files Modified**: <List of modified file paths or "None">
- **Tests Executed**: <Exact commands/checks run or "None (documentation-only task)">
- **Test Results**: <Observed pass/fail output or "N/A">
- **Pending Work**: <Remaining sub-tasks>
- **Dependencies or Blockers**: <Blockers or cross-team dependencies>
- **Recommended Next Task**: <Single clear next action>
```
