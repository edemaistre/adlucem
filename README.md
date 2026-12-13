# Logiciel Cadran Solaire (codename Gnomon)

A design suite for sundials. This repository holds a local-first web application in which a person enters a place and the orientation of a plane surface, gets a plane sundial computed for them, watches its shadow move, and exports the drawing at 1:1 scale. The astronomy is checked against JPL Horizons and the plane geometry against independent formulas (see `docs/gates/`); nothing has been printed, assembled or compared with the real Sun yet (owner items in `docs/MORNING_REVIEW.md`). Created 2026-12-12. The scope of the first overnight run is Phases 1 to 3 of `docs/MASTER_PLAN.md` (astronomy kernel, plane-dial kernel with a Drawing IR, web application).

Read `docs/OVERNIGHT_ORDER.md` (rules of the run), `docs/MASTER_PLAN.md` (the long-term contract), `docs/STATE.md` (where things are) and `docs/conventions.md` (frames and signs).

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

Current state: Phases 1 to 3 plus five extra instruments (analemmatic, solver, shepherd, bifilar, equatorial ring) are built and self-certified, pending owner review. Full suite: 81 files, 1035 tests passing (2026-12-13). Nothing has been printed, assembled or compared with the real Sun. Read `MORNING_REPORT.md` for evidence, gate verdicts, known limits and owner checks; `docs/STATE.md` for the handoff.

**Resume this work:** 2026-12-12 `claude --resume df5585cc-2cc9-4049-a233-29328659b43d`
