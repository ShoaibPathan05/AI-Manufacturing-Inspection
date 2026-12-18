# Inspection Reports Directory (`reports/`)

- **Owner**: Developer 2 — Backend Developer 2 (Backend & Database)
- **Status**: Empty (Report generation not yet implemented)

## Purpose
Stores automated inspection report artifacts (e.g., generated PDF, HTML, or JSON report exports) produced by the backend report service for completed inspections.

## Guidelines
- Generated report files (`*.pdf`, `*.html`, `*.json`) are gitignored by default so local test runs do not pollute Git history.
- Report data structures and download endpoints are specified in [../docs/08_DATABASE_DESIGN.md](../docs/08_DATABASE_DESIGN.md) and [../docs/09_API_DOCUMENTATION.md](../docs/09_API_DOCUMENTATION.md).
