# Logiciel Cadran Solaire (AdLucem)

Read README.md first, then docs/STATE.md. Rules of the current run: docs/OVERNIGHT_ORDER.md. Frames and signs: docs/conventions.md (change it before changing code).

State (2026-12-13): first overnight run, Phases 1 to 3 built and self-certified, pending owner review; see docs/STATE.md and docs/gates/. Final report: MORNING_REPORT.md. Coverage: docs/gates/COVERAGE.md. Suite: 81 files, 1035 tests green.

Rules for this folder:
- Kernel packages (astro, gnomonics, document, drawing) are pure TypeScript: no clock, no randomness, no host APIs (ESLint enforces it).
- Never weaken a test or change a threshold. Reference values come from fetched sources with provenance, never from memory.
- Local only: no deployment, remote, account or paid service.
- Session logs go in docs/STATE.md and docs/DECISIONS.md, not here.

**Resume this work:** 2026-12-12 `claude --resume df5585cc-2cc9-4049-a233-29328659b43d`
