# Coverage (vitest, V8 provider)

Date: 2026-12-13, run started 01:39 CET. Node 22, vitest 5.1.2, `@vitest/coverage-v8` 5.1.2. Provider is not set in `vitest.config.ts`; it was given on the command line.

Command (from the repository root; `GNOMON_SKIP_BENCH_GUARD=1` is the switch the existing `perf.gate.test.ts` honours for coverage runs; the report directory was outside the repository, in a scratch folder, so the run left nothing in the repository):

```
GNOMON_SKIP_BENCH_GUARD=1 pnpm exec vitest run --coverage --coverage.provider=v8 \
  --coverage.reporter=json-summary --coverage.reporter=text-summary --coverage.reportOnFailure=true \
  --coverage.include='packages/*/src/**/*.{ts,tsx}' --coverage.include='apps/*/src/**/*.{ts,tsx}' \
  --coverage.include='tools/validation/{src,scripts}/**/*.ts' --coverage.exclude='**/*.test.*' \
  --coverage.reportsDirectory=<scratch dir>
```

Result of the run: 79 test files, 1,023 tests, 1,022 passed, 1 failed (`apps/web/src/view2d/drag.perf.test.tsx`, Lyon civil-time dial, p95 22.2 ms against a limit of 20 ms; the same file passes, 5 of 5, when run alone without coverage; coverage instrumentation slows the code). The test and the threshold were not changed. A first attempt without `GNOMON_SKIP_BENCH_GUARD` also failed `perf.gate.test.ts` (ratio 3.44 against a 20 percent guard), for the same reason, and its report failed to build because the include pattern matched HTML and C files in `tools/validation/raw`; the final command above restricts the include to TypeScript.

| Package | Files | Line coverage | Branch coverage |
|---|---|---|---|
| packages/astro | 17 | 100.00% (472/472) | 98.24% (223/227) |
| packages/document | 12 | 99.74% (759/761) | 94.55% (607/642) |
| packages/drawing | 6 | 100.00% (268/268) | 99.59% (244/245) |
| packages/exporters | 12 | 98.75% (946/958) | 89.59% (637/711) |
| packages/gnomonics | 40 | 98.93% (2670/2699) | 90.02% (1814/2015) |
| packages/ui | 1 | no executable lines | no branches |
| apps/web | 64 | 51.34% (1185/2308) | 43.94% (787/1791) |
| tools/validation | 8 | 53.33% (536/1005) | 54.73% (295/539) |
| All | 160 | 80.69% (6836/8471) | 74.66% (4607/6170) |

Reading the table:

- The kernel packages are at or near the Gate thresholds (`cov:kernel` in `package.json` requires 95 percent lines and 90 percent branches for `packages/astro`; the run above gives 100.00 and 98.24). `packages/exporters` branches (89.59) and `packages/gnomonics` branches (90.02) have no stated threshold.
- `apps/web` is low because its browser journeys and feature specs run in Playwright (`pnpm e2e`) and are not part of this vitest coverage. The vitest figure covers only the unit and jsdom tests. Files at 0 percent in vitest include `App.tsx`, `instruments/InstrumentsPanel.tsx`, `instruments/SolverPanel.tsx`, `panels/DocumentsPanel.tsx`, `modules/view3d/engine.ts` and `state/clock.ts`; they are exercised only by the Playwright specs. No browser coverage was measured, so the real coverage of those files is not known.
- `tools/validation` is low because its fetch and data-generation scripts (`scripts/fetch-horizons*.ts`, `generate-data.ts`, `generate-eop-data.ts`) are run by hand and are not tested.
- Line and branch coverage show which code ran, not that the assertions are strong. Mutation testing is deferred by the overnight order, so test strength has not been measured.
