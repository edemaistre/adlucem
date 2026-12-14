# AdLucem

A design suite for sundials. Enter a place and the surface the dial is fixed to (ground, wall, tilted plane, polar, equatorial, meridian), see the dial computed for it with the shadow moving over the day, and export the drawing at 1:1 scale (PDF tiled on ordinary paper, SVG, DXF, CSV). It runs on your computer: no account, no upload, no telemetry. English and French.

- Two ways to work: **Guided** (seven steps in plain words) and **Expert** (every setting in tabs). The dial type, place, size, lines and gnomon can be changed at any time in both.
- The astronomy is checked against JPL Horizons and the plane geometry against independent formulas (see `docs/gates/`). Nothing has been printed, assembled or compared with the real Sun yet: see `docs/MORNING_REVIEW.md` for what still needs a human.

## Install and run

Web (any modern browser), Node 22 and pnpm 10:

```
pnpm install
pnpm dev                    # http://127.0.0.1:5173
pnpm build && pnpm serve    # production build on http://127.0.0.1:4173
```

Desktop apps (Electron, unsigned) are attached to each GitHub release: macOS (universal dmg and zip), Windows x64 (portable zip and installer), Linux amd64 (.deb). They make no network request of their own. Because they are not signed, macOS and Windows show a warning on first launch: see `apps/desktop/README.md` and `docs/RELEASE.md` for the steps, the checksums and how to rebuild them.

## Test

```
pnpm check      # typecheck, lint, unit tests
pnpm exec vitest run
pnpm e2e        # Playwright journeys against a production build
```

## Licence

MIT, see `LICENSE`. Third-party material (fonts, astronomical data, illustrations) is listed in `THIRD_PARTY_NOTICES.md` and `docs/licences-data.md`. The redistribution terms of two openly published data tables (VSOP87 and IERS EOP C04) are not stated in the source files; if you hold rights in them and want a change, open an issue.

## For contributors

Read `docs/conventions.md` first (frames and signs are where dials go wrong), then `docs/STATE.md`, `docs/DECISIONS.md` and `docs/MASTER_PLAN.md`. Kernel packages (astro, gnomonics, document, drawing) are pure TypeScript with no clock, randomness or host APIs. A test is never weakened and a threshold never changed to make a result pass; reference values come from fetched sources with provenance.

## Layout

- `packages/astro`: time scales and the Sun. `packages/gnomonics`: plane-dial kernel. `packages/document`: Dial Document schema, presets, undo, share link. `packages/drawing`: Drawing IR (millimetres, y up). `packages/exporters`: SVG, DXF, CSV, tiled PDF.
- `apps/web`: the application (Vite and React). `tools/validation`: reference fixtures and oracle scripts.
- `docs/`: plan, state, decisions, ADRs, gate reports, conventions.

## Commands (Node 22, pnpm 10)

```
pnpm install
pnpm dev        # dev server on http://127.0.0.1:5173
pnpm build && pnpm serve   # production build served on http://127.0.0.1:4173
pnpm exec vitest run   # all unit and integration tests
pnpm check      # typecheck, lint, unit tests (the drag timing tests are sensitive to machine load)
pnpm e2e        # Playwright journeys against the production build
```

Current state (2026-12-14): Phases 1 to 3 plus five extra instruments (analemmatic, solver, shepherd, bifilar, equatorial ring) are built and self-certified, pending owner review. Full suite: 99 files, 1289 tests passing. Nothing has been printed, assembled or compared with the real Sun. Read `MORNING_REPORT.md` for evidence, gate verdicts, known limits and owner checks; `docs/STATE.md` for the handoff.

