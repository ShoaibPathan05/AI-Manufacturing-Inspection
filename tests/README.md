# Test Suites (`tests/`)

> **Ownership**: Separated strictly by developer role.

## Directory Structure

- `ai-tests/` (**Developer 1 — Shoaib Pathan / AI/ML integration verification**): Preprocessing unit tests, inference output schema tests, clean vs. defective sample checks, and latency benchmarks.
- `backend-tests/` (**Developer 1 — Shoaib Pathan**): Quality scoring unit tests, PASS/FAIL rule tests, upload validation tests, DB persistence tests, and API endpoint integration tests.
- `frontend-tests/` (**Developer 2 — Frontend Developer**): Component tests, upload/camera state tests, bounding-box scaling tests, and UI flow checks.

## Verification Rule
Never mark any test checklist item in [../docs/13_TESTING.md](../docs/13_TESTING.md) as passing without executing the test after your final edit and observing the output.
