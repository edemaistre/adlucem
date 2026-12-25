# Logiciel Cadran Solaire (AdLucem)

Read README.md first, then docs/STATE.md. Rules of the current run: docs/OVERNIGHT_ORDER.md. Frames and signs: docs/conventions.md (change it before changing code).

State (2026-12-14): Phases 1 to 3 built and self-certified, pending owner review; UI reworked (dial menu, settings menu, introduction, (?) help); desktop builds in apps/desktop (docs/RELEASE.md); published as an open source repository. See docs/STATE.md, docs/BACKLOG.md. Suite: 100 files, 1339 tests green. Languages: en, fr, es, de, it.

Rules for this folder:
- Kernel packages (astro, gnomonics, document, drawing) are pure TypeScript: no clock, no randomness, no host APIs (ESLint enforces it).
- Never weaken a test or change a threshold. Reference values come from fetched sources with provenance, never from memory.
- No paid service, API key, telemetry or administrator rights. Publication to GitHub was allowed by the owner on 2026-12-14 (docs/DECISIONS.md).
- Session logs go in docs/STATE.md and docs/DECISIONS.md, not here.


Local-only context (gitignored, read it when resuming): `docs/internal/` (README, 05-open-items.md has the latest session state), `SESSIONS.local.md` (resume lines) and `video/` (tutorial film sources, `video/SKILLS_LOG.md`). The repository is public: never add session ids or links to tracked files or commits.
