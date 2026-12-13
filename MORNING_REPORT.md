> Renamed to AdLucem on 2026-12-13. The software was called Gnomon in the first overnight run; the body below uses the new name for the product. The sundial part, the gnomon, keeps its name.

# Morning report: AdLucem, first overnight run

Written 2026-12-13 at about 02:00 CET from the repository state. Run started 2026-12-12 22:59 CET. Every gate verdict below is SELF-CERTIFIED, PENDING OWNER REVIEW. No owner review, print test or sunny-day comparison has happened. Nothing was deployed, pushed or published.

## 1. How to run it

Runtime in this run: Node v22.23.0, pnpm 10.29.1 (`engines`: node >= 22). Playwright browsers (Chromium, Firefox, WebKit) and Poppler (`pdftotext`, `pdftoppm`, for the scale and French-journey checks, `brew install poppler`) must be installed.

From the repository root (`~/Developer/perso/2026-12-12 Logiciel Cadran Solaire`):

| Purpose | Command | URL |
|---|---|---|
| Install | `pnpm install` | none |
| Dev server | `pnpm dev` | http://127.0.0.1:5173 |
| Production build | `pnpm build` | none |
| Serve the production build | `pnpm serve` (after `pnpm build`) | http://127.0.0.1:4173 |
| Unit and integration tests, everything | `pnpm exec vitest run` (or `pnpm test`) | none |
| Kernel and validation only | `pnpm exec vitest run packages tools` | none |
| Typecheck, lint, tests | `pnpm check` (`pnpm typecheck`, `pnpm lint`, `pnpm test`) | none |
| Kernel coverage with thresholds | `pnpm cov:kernel` | none |
| Browser journeys J1 to J5, one engine per run | `cd apps/web && ADLUCEM_ENGINES=chromium pnpm exec playwright test -c e2e/journey.config.ts` (same with `firefox`, `webkit`) | builds and serves on 4173 |
| Feature specs, three engines | `cd apps/web && ADLUCEM_ENGINES=chromium,firefox,webkit pnpm exec playwright test -c e2e/core.config.ts` | builds and serves on 4175 |
| Scale truth on the stored downloads | `pnpm exec vitest run tools/validation/src/gate3-scale.test.ts` | none |

`pnpm e2e` also exists (Playwright journeys against the production build). The drag timing tests are sensitive to machine load (see section 6).

Run in this session, 2026-12-13 01:51 to 01:53: `pnpm exec vitest run` gave **81 test files passed (81), 1035 tests passed (1035)**, duration 89 s. A second run of `packages/gnomonics/src/instruments` gave 11 files, 105 tests, all passed. The dev server is not left running.

## 2. What works, what is partial, what is missing

### Works, with evidence from this run

| Item | Evidence |
|---|---|
| Astronomy kernel: Sun against JPL Horizons, equation of time, topocentric direction, rise and set, time zones | `packages/astro`, `tools/validation` tests (all inside the 1035). Numbers in section 3. |
| Plane-dial kernel and Drawing IR: closed forms, 100,000 random dials, properties, edge matrix, determinism | `packages/gnomonics`, `packages/drawing` tests. Numbers in section 3. |
| Exporters: tiled true-scale PDF, SVG, DXF (R12), CSV | `packages/exporters` tests; downloaded files re-measured by independent readers in `tools/validation/src/gate3-scale.test.ts` (16 tests, ruler error at most 0.0087 mm). |
| Web application: guided flow, expert panel with live 2D view, places and orientation, line families, time scrubber and "now" shadow, save and open, share link, undo, install sheet, watch panel, 3D view, gallery, English and French, offline use | Journeys J1 to J5 on Chromium, Firefox and WebKit (7 of 7 specs per engine in the 01:20 rerun) and feature specs (212 passed, 4 skipped on three engines, run twice at about 01:25). Screenshots: 125 files in `docs/screenshots/` written between 2026-12-12 23:45 and 2026-12-13 01:24 (15 `journey-*`, 15 `instruments-*`, 7 `module-*`, 10 `web-*`, 78 `qa-*`). |
| Bundle, accessibility, i18n, console | `apps/web/src/testing/bundle.budget.test.ts` (inside the 1035), `feature-a11y-i18n.spec.ts` (axe on 8 states), `i18n.test.ts`. |
| README run commands | `pnpm build`, `pnpm serve` and `pnpm dev` each answered HTTP 200 during the honesty pass and were stopped. |

Counts from the last full numbers on record: vitest 81 files and 1035 tests (this run, 01:52). Journeys 5 specs plus 2 proof specs, 7 of 7 per engine on 3 engines. Feature specs 212 passed and 4 skipped per run on 3 engines.

### Partial

- Shadow-point orientation solver: verdict PARTIAL (see extras below).
- Gate 1 criterion G1.3 holds except within 0.02 degree of a pole.
- Timing: LCP and the real-browser drag timing exist for Chromium only.
- "Three engines" means headless Playwright builds with software rendering, not the browsers installed on your machine.
- Coverage: the web app is at 51.34 percent lines under vitest because the Playwright specs are not instrumented, so its real coverage is unknown.

### Missing

- Desktop tracer bullet (deferred by the order).
- City list: no openly licensed gazetteer could be fetched. Places are typed coordinates, browser geolocation, and an editable IANA time zone list.
- Mutation testing across the codebase (deferred by the order; only the five extras were mutation-audited by hand).
- A printed dial, a sunny-day comparison, a first-time-user test (owner items).
- Phases 4 to 11 of the master plan.
- Bifilar, shepherd, analemmatic and equatorial ring exports are not wired into the `gnomonics` index; the ring is not in the web app. The solver and the instruments live in two expert tabs (More instruments, Find my wall orientation).

### Extras (oracle test names and agreement)

All five are in `packages/gnomonics/src/instruments/`. Each oracle is a physical ray cast written in the test, sharing no geometry with the implementation. The measured values are printed by the tests with `console.log`, which the default reporter did not show in this run, so the figures below are the asserted tolerances (the tests passed) and, for the solver, figures from its README (earlier run).

| Instrument | Oracle test | Agreement |
|---|---|---|
| Horizontal analemmatic dial | `analemmatic/analemmatic.test.ts`: "the shadow line of the stick passes through the hour point", "with the stick height g = a s_z / cos(d) the shadow of the tip lands exactly on the hour point", "simulateShadow agrees with the ray cast" | worst distance over semi-major axis asserted <= 1e-9. Reading is from the shadow line of a vertical stick, not the tip. |
| Shadow-point orientation solver | `solver/solver.oracle.test.ts`: "kernel nodus shadow equals the ray cast (1e-9 mm)", noise-free recovery, "least squares equals the rigid-frame direct solution to 1e-9 degree" | README: noise-free worst angle error 1.1e-13 degree over 300 cases (limit 0.01); independent astronomy-engine Sun, worst 8.6e-3 degree (3 or more observations over 3 h or more); two observations against a direct solution 1.1e-13 degree. |
| Shepherd's dial | `shepherd/shepherd.test.ts`: ray cast through the peg tip (marching plus bisection against the cylinder) against hour marks, `simulateShepherd`, `unrollToCylinder` | relative error asserted <= 1e-9. |
| Horizontal bifilar dial | `bifilar/bifilar.oracle.test.ts`: "closed form equals the oracle to 1e-9 of the dial size, 4000 random cases", "the Sun ray through the crossing meets both wires, 3000 cases", "crossing, wire shadow ends and the time read back, 300 random instants" | 1e-9 of dial size asserted. Sampled-curve clipping worst 0.0192 mm for a 0.02 mm tolerance (README). |
| Equatorial ring | `equatorialRing/equatorialRing.test.ts`: rod reading (a) hour marks at the ray-cast shadow, pinhole reading (b) hours, light spot and date curves, "prints the measured agreement" | 1e-9 of the pattern size asserted. |

Extras audit result (`docs/gates/EXTRAS-AUDIT.md`): I audited the five instruments with 62 hand-chosen mutants. 24 survived the original tests (23 real gaps and 1 equivalent mutant). I added 27 tests in five `*.audit.test.ts` files that kill every real gap, so only the equivalent mutant survives. Verdicts: analemmatic, shepherd, bifilar and equatorialRing PASS; solver PARTIAL. No source file was edited; all mutation work ran in scratch copies. The whole suite is green at 81 files and 1035 tests. I wrote `docs/gates/EXTRAS-AUDIT.md` and added one line to `docs/DECISIONS.md`.

Why the solver is PARTIAL: the unknown-height recovery, the coverage runs and the outlier runs build both data and solution from the kernel Sun, so a kernel Sun error would cancel. The only independent astronomy check is the known-height recovery with astronomy-engine. None of the five was checked against a published dial or a book.

Coverage: Coverage table written to docs/gates/COVERAGE.md (overall 80.69% lines, 74.66% branches; kernel packages 98.75-100% lines). Docs audited and softened. README run commands work: pnpm build, pnpm serve and pnpm dev each answer HTTP 200 and were stopped. Two defects found: the tests leave temp directories outside the repo, and the in-app text overclaims in two places. No apps/web or kernel source was edited. At the end, `vitest run packages tools` passed 854 of 854. I did not rerun the full suite after the doc edits, which only touched markdown. (The full suite was rerun later at 01:52 for this report: 1035 of 1035.) Afterwards (02:00) the test scratch directories were moved inside the repository (`.cache/test-tmp`, git-ignored; 550 older directories from earlier runs remain in the OS temp folder, owner may delete them) and the welcome text in English and French was reworded to 'computed for the place and wall you enter'. A second overclaiming phrase, if any, was not located.

## 3. Gates 1 to 3

Verdicts copied from `docs/gates/GATE-1.md`, `GATE-2.md`, `GATE-3.md`. None is upgraded. Each gate is SELF-CERTIFIED, PENDING OWNER REVIEW, with a self-audit instead of an independent audit (`GATE-1-AUDIT.md`, `GATE-2-AUDIT.md`, `GATE-3-AUDIT.md`).

### Gate 1: astronomy and time kernel

| Criterion | Verdict | Evidence |
|---|---|---|
| G1.1 Sun RA and Dec in TT, 5" over 1800 to 2200 (stretch 1"), 1' over -1000 to +3000 | PASS, stretch met | `tools/validation/src/gate1-horizons.gate.test.ts`, 20,000 plus 4,000 Horizons instants. Max separation 0.520" (1800 to 2200), 2.315" (-1000 to +3000). |
| G1.2 equation of time within 0.5 s | PASS | Same file, 3,052 instants. Max 0.032 s with identical time-scale inputs, 0.035 s end to end. |
| G1.3 topocentric direction within 0.005 degree; rise and set within 10 s up to latitude 60 | PASS with one declared exclusion (within 0.02 degree of a pole). `docs/MORNING_REVIEW.md` lists G1.3 as not fully closed | Below 88 degrees n = 5,750, max 0.00159 degree. Inside EOP data below 89.9 degrees max 0.00114 degree. 89.9 to 89.98 degrees max 0.00421 degree. Outside data below 89 degrees max 0.00226 degree. Within 0.02 degree of a pole azimuth differs by up to 0.038 degree inside the data, 0.34 degree outside, degrees at exactly 90 (elevation holds to 0.0002 degree). Rise and set max 0.0446 s over 144 crossings. |
| G1.4 edge cases, no NaN, no exception | PASS | `packages/astro/src/edge-cases.test.ts` (31 tests), `timezone.gate.test.ts`. |
| G1.5 coverage 95 % lines and 90 % branches; 100,000-case properties; mutation score | PASS for coverage and properties; mutation DEFERRED | `pnpm cov:kernel`: lines 100 %, branches 98.23 %. `properties.gate.test.ts`: 15 properties, 100,000 cases each. |
| G1.6 error budget quantified | PASS | `docs/error-budget.md`, table parsed by `provenance.test.ts`. |

### Gate 2: plane-dial kernel and Drawing IR

| Criterion | Verdict | Evidence |
|---|---|---|
| G2.1 closed forms for seven plane classes within 1e-9 of dial size | PASS | `closedform.test.ts`, 14 dials. Hour lines 4.5e-16, shadow tips 3.9e-11 of size. |
| G2.2 general path against closed form within 1e-6, 100,000 random dials | PASS | `generalVsClosed.gate.test.ts`. Worst 3.66e-12. |
| G2.3 properties | PASS | `properties.test.ts` (hour lines meet at centre, straight equinox line, equivalent location, mirror, continuity). |
| G2.4 edge-case matrix | PASS | `edge.test.ts`, 495 renders. |
| G2.5 IR invariants and determinism | PASS | Same file and `render.test.ts`, byte-identical across processes. |
| G2.6 performance | PASS | `perf.gate.test.ts`: warm median 3.8 ms stored baseline; 300 random dials worst 2.62 ms. The 20 percent guard fails under coverage instrumentation (see section 6). |
| G2.7 coverage 95 % lines, 90 % branches; mutation | PASS for coverage; mutation DEFERRED | Lines 98.84 %, branches 96.26 %. |
| Audit follow-ups: exact zodiac and sidereal lines; gallery dials draw lines; thick style | PASS | `exactSun.test.ts`, `gallery.test.ts`, convention in `docs/conventions.md` section 7 (the reading-edge rule is the project's own choice, not checked against a book). |

### Gate 3: web application, Stage A

| Criterion | Verdict | Evidence |
|---|---|---|
| J1 horizontal dial to tiled PDF (A4, A3, Letter) | PASS (3 of 3 engines) | `journey-1-horizontal-pdf.spec.ts`; A4 6 sheets, A3 4, Letter 6; page and Node IR numbers differ by at most 3.13e-13 mm. |
| J2 declining wall dial, analemmas, daylight-saving numerals, DXF | PASS (3 of 3 engines, rerun 01:20). It was PARTIAL in the first version | `journey-2-declining-dxf.spec.ts`; R12 DXF, 44 entities; numerals carry the civil clock hour. Owner to confirm the rule. |
| J3 shared link reproduces an identical IR | PASS (3 of 3 engines) | `journey-3-shared-link.spec.ts`; browser contexts byte-identical; Node recomputation within 5.68e-14 mm, not byte-identical. |
| J4 offline reload | PASS (3 of 3 engines) | `journey-4-offline.spec.ts`; 0 external requests; offline PDF ruler 100.00 mm. |
| J5 whole flow in French | PASS (3 of 3 engines) | `journey-5-french.spec.ts`; 0 English leaks in about 3,700 visible strings. |
| SCALE: ruler 100.00 +-0.05 mm, coordinates 1e-4 mm, tiles 0.1 mm | PASS | `gate3-scale.test.ts`: ruler error at most 0.0087 mm, coordinates 6.3e-5 mm, tiles 3.1e-5 mm. |
| INTERACTIONS: print-ready PDF in at most 12 | PASS | `feature-guided.spec.ts`: 10 full walkthrough, 4 shortest. |
| REDRAW: drag p95 at most 20 ms | PASS | Chromium p95 0.70 ms. jsdom test fails under coverage (22.2 ms), passes alone. |
| LCP at most 2.5 s | PASS (Chromium only) | `feature-perf.spec.ts`, 1,412 ms median. |
| BUNDLE initial JS at most 350 kB gzipped | PASS | 183.7 kB at the journey build; 215.41 kB in a `pnpm build` at 02:00. |
| A11Y no serious or critical issue | PASS | `feature-a11y-i18n.spec.ts`, axe on 8 states. |
| I18N, CONSOLE | PASS | `i18n.test.ts` (22 tests); no console error in 15 journey runs. |
| TRACER desktop tracer bullet | DEFERRED | Order section 2.4. |
| [owner] print and ruler check, sunny-day comparison | OWNER ACTION | `docs/MORNING_REVIEW.md`. |
| [owner] first-time user in under two minutes | OWNER ACTION | `docs/MORNING_REVIEW.md`. |

## 4. Decisions taken on the owner's behalf

Full list in `docs/DECISIONS.md` (136 lines). Most important first.

1. Section 9 defaults adopted: AdLucem (formerly the codename Gnomon), permissive licences, no cloud, beginner persona, English and French, TypeScript kernel, no paid services, thresholds as written.
2. The Instant is UTC, UT1 = UTC + UT1-UTC from IERS EOP C04 (Paris Observatory copy, licence text absent). It was UT1 at first. Azimuth refers to astronomical north as Horizons does. `docs/conventions.md` still says UT1 and was not updated.
3. Civil numerals: with civil time and daylight saving, hour lines carry the civil clock hour (an uncorrected Paris dial labels apparent noon XIV). Positions never change.
4. Reference data: JPL Horizons reached; NREL SPA unreachable, so astronomy-engine 2.1.19 serves as a coarse secondary oracle at about 1 arcminute.
5. No city list: no openly licensed gazetteer fetched. Typed coordinates, geolocation, IANA list.
6. Thick styles use a reading-edge rule written into conventions section 7, not checked against a book. Equatorial preset uses a style perpendicular to the plate of 0.15 x size.
7. Exporters: DXF is R12 only; PDF in points with exact tile translations, 400-sheet cap; CSV only (no XLSX); Helvetica widths from Adobe core-14 AFM.
8. Shell: share link prefix `g1.` (raw deflate, Adler-32, base64url, bounded decode); documents saved by download and file input; Letter default for en-US and en-CA.
9. Kernel and offline: TypeScript pinned to 6.0.3 (typescript-eslint support); internal packages consumed as source; offline plugin wired into the web build; `@axe-core/playwright` added as a dev dependency.
10. Extras: shepherd, analemmatic, bifilar, equatorial ring and solver conventions chosen by the agents and documented in each README; the Drawing IR was not changed for them.
11. Test changes: Gate 1 tests that encoded Instant = UT1 were replaced by stricter versions, each with a comment; no limit was loosened. The a11y-i18n failures seen once were not reproduced and nothing was changed for them.

## 5. Owner checks waiting (from `docs/MORNING_REVIEW.md`)

Gate 0 and conventions
- Approve `docs/conventions.md`, `docs/adr/` and the section 9 defaults. Conventions section 9 (mapping to the literature) is marked to verify. Update the convention text from UT1 to UTC.

Gate 3
- Print one dial, check the 200 mm ruler within 0.5 mm, assemble it, compare with true solar time on a sunny day (target 2 minutes), log it before Gate 5.
- One person who has never made a dial completes the first journey unaided in under two minutes.
- Desktop tracer bullet on macOS, Windows, Linux not run.
- Confirm the civil clock numeral rule.

Exporters
- Print one tiled PDF at 100 percent, measure the ruler, assemble two sheets.
- Open one DXF in your CAD or laser software (layers, millimetres, degree sign shown as `\U+XXXX`).
- Open one SVG in Inkscape or Illustrator (not installed here).
- Read the install sheet wording in English and French.

Gate 1 and astronomy
- Polar caps and G1.3 exclusion; astronomical-north definition; IERS UT1-UTC and polar motion refresh before mid-2027; delta T extrapolation figures are engineering estimates.
- Licences: IMCCE VSOP87 files, ERFA BSD-3 text with `nut00b-data.ts`, IERS EOP C04 sample (`docs/licences-data.md`).
- Fetch the NREL SPA worked example as a secondary check.
- Decide whether a better `standardOffsetMinutes` rule is worth an extra data source (20 irregular zones).

Web
- Look at the 3D view on a real GPU and try the offline reload in your own browser.
- Run the app on a real display, drag layers, print the PDF and measure the 100 mm ruler.
- French copy has had no native review.
- Decide on bundling a gazetteer (for example GeoNames above 15,000 population, CC BY 4.0, about 1 MB).
- Add `dist-offline-e2e` and similar build folders to the ESLint ignores (repository lint failed on generated bundles earlier; `pnpm lint` was reported clean at the Gate 3 rerun).
- Confirm the thick-style reading-edge rule before fabricating a thick-style dial.

Extras
- Check the analemmatic dial (Waugh, Savoie), the bifilar dial (Michnik, Foster-Mayall), the equatorial ring (a real ring or Waugh, Rohr) against a book; confirm the solver wording for a horizontal surface.
- Numerals may be drawn down to 60 percent of the document height; the UI could show `RenderInfo.warnings`.

## 6. Known bugs and limits, most serious first

1. Nothing has been printed, built or compared with the real Sun. Every scale and time claim rests on software readers and the Horizons fixtures.
2. Instants are UTC with UT1 from IERS EOP data. After 2026-11-09 UT1-UTC is extrapolated (stated uncertainty 0.31 s at one year, 1.8 s cap). Refresh the table before relying on dates after mid-2027.
3. G1.3 near the poles: within 0.02 degree of a pole azimuth is not reproduced to 0.005 degree (IERS C04 and Horizons EOP files differ by 3 to 30 mas). Elevation holds.
4. Mutation testing is deferred. Only the five extras were audited by hand (62 mutants). Line coverage 80.69 percent overall, web app 51.34 percent under vitest, `tools/validation` 53.33 percent.
5. `standardOffsetMinutes` is wrong at some instants in 20 irregular time zones (permanent standard time changes, negative or double daylight saving). Civil-time correction there can be one hour off in some years.
6. Delta T after 2027-06-28 is an extrapolation with an engineering uncertainty (4.9 s in 2050, 61 s in 2200).
7. Honesty pass: test scratch directories now live in `.cache/test-tmp`; the welcome text was reworded; a second overclaiming in-app phrase was reported but not located.
8. No gazetteer: the user types coordinates.
9. 3D view tested in software WebGL only (Firefox logs "WebGL context was lost" there).
10. Export labels are English in places: kernel validation messages and instrument form messages appear in English inside a translated wrapper; the PDF labels follow the interface language.
11. The page and Node Drawing IR differ at about 3e-13 mm (not byte-identical across V8 builds). The shared-link guarantee is identity between browser contexts of one engine and identical exports.
12. Bifilar, ring and shepherd conventions, and the analemmatic reading rule, are not checked against books. Their ray-cast oracles confirm geometry only.
13. Timing guards are load sensitive. `perf.gate.test.ts` (ratio guard) and `apps/web/src/view2d/drag.perf.test.tsx` fail under `--coverage` (ratio 3.44 against a 20 percent guard; Lyon civil-time p95 22.2 ms against 20 ms) and pass without it. Run coverage with `ADLUCEM_SKIP_BENCH_GUARD=1`.
14. A flaky failure of the a11y-i18n spec (9 failures in one full run) was seen once and not reproduced in two full three-engine runs (212 passed each) nor in 51 of 51 runs under CPU load. Cause unknown.
15. Firefox and WebKit run as headless Playwright builds; LCP and real drag timing were measured on Chromium only.
16. DXF R12 has no line weights or unit variable; text outside ASCII is written as `\U+XXXX`. The PDF base-14 fonts print characters outside Windows-1252 as `?` with a warning.
17. Not done in the kernel: a drawn sunlit-domain polygon and horizon masks on hour lines.

## 7. What the next run should do

1. Owner review first: read sections 5 and 6, run the print and ruler check, answer the open decisions (polar caps, gazetteer, standard offset rule, numeral rule, licences).
2. Find the second overclaiming in-app text from the honesty pass. Update `docs/conventions.md` (Instant is UTC; a first edit was made on 2026-12-13).
3. Refresh the EOP table (`generate-eop-data.ts --refetch`), fetch the NREL SPA example, and re-run Gate 1.
4. Run mutation testing on the kernel packages and on the Phase 2 line families, with a stated operator set and score threshold.
5. Check the extras against books (Waugh, Savoie, Michnik, Foster-Mayall, Rohr), wire the instrument exports and the ring into the web app, and make the solver tests independent of the kernel Sun for the unknown-height case.
6. Add Firefox and WebKit timing measurements; measure browser coverage for `apps/web`.
7. Run the 3D view and offline reload on a real GPU and browser; get native review of the French copy.
8. Decide Phase 4 scope (maps, sensors, desktop tracer bullet) only after the Gate 3 owner items are logged.


## Update 2026-12-13, after the owner opened the app

Bug found by the owner and fixed: the on-screen 2D view left the closing edge of every closed shape undrawn, so the plate showed no border on one side on most examples. Cause: `apps/web/src/view2d/Dial2D.tsx` rendered closed polylines as open SVG polylines. Fixed by drawing polygons; `apps/web/src/view2d/closedOutline.test.tsx` covers every gallery example and fails on the old code (12 failures). Exports (SVG, DXF, PDF) were not affected. The Gate 3 screenshots in `docs/screenshots/` taken before this fix show the defect; they were not regenerated. The Gate 3 audit and the UX review did not catch it, which is a gap in the visual checks: no test compared the drawn view with the outline in the Drawing IR before this one.
