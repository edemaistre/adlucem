# Gate 3 report: Web MVP (Stage A, online)

Verdict requested: SELF-CERTIFIED, PENDING OWNER REVIEW (written 2026-12-13 from the repository state; no owner review has happened).

## Summary

- A guided and an expert web application (`apps/web`) draws a dial from the Drawing IR, exports a tiled true-scale PDF, SVG, DXF, CSV, gnomon template and install sheet, shares by link, reloads and exports offline after one visit (journey J4, headless Chromium, Firefox and WebKit) and runs in English and French.
- Five scripted journeys (`apps/web/e2e/journey-*.spec.ts`) were run on Chromium, Firefox and WebKit, each engine in its own run, against the production build served on port 4173. All 15 runs were repeated on 2026-12-13 01:20 after the kernel changes (numeral placement, equatorial preset, 12-hour folding, daylight-saving numerals) and passed again. J2 now passes in full: with civil time and daylight saving the numerals carry the civil clock hour (`docs/conventions.md` section 7).
- Scale truth is measured on the files the real application downloaded in the browser, with readers that share no code with the exporters (pdfjs-dist, poppler `pdftotext -bbox`, a 600 dpi `pdftoppm` raster, and own SVG and DXF parsers in `tools/validation/src/gate3-parsers.ts`). The ruler error is at most 0.0087 mm (limit 0.05), coordinates agree with the IR within 6.3e-5 mm (limit 1e-4), sheets reassemble within 3.1e-5 mm (limit 0.1).
- Interactions to a print-ready PDF: 10 for the full walkthrough, 4 for the shortest path (limit 12). Drag redraw p95 0.70 ms in Chromium. LCP 1,412 ms median (limit 2.5 s). Initial JavaScript 183.7 kB gzipped in `dist` (limit 350 kB). Accessibility, string externalisation, pseudo-locale, right-to-left and console checks pass.
- Not done: the desktop tracer bullet (deferred by the overnight order), the two owner items (print and ruler check with a sunny-day comparison; a first-time user in under two minutes), LCP and drag timing on Firefox and WebKit (the existing specs measure them on Chromium only).

Build under test (final full run, 2026-12-13 about 00:43 to 00:46, after the UX and journey agents finished): journeys on `apps/web/node_modules/.cache/gnomon-journey`, asset manifest version `31893eccba9b`, initial JavaScript 183.0 kB gzipped; feature specs on their own build `apps/web/node_modules/.cache/gnomon-core` (port 4175); skeleton and offline specs on `apps/web/dist` (port 4173). The first version of this report was written against manifest `1139cd669c75`; every number below was re-measured in the final run and is listed in the section "Final full run".

## Checklist

Engines that ran: chromium (Playwright 1.66 Chromium), firefox (the Playwright Firefox build, folder firefox-1586), webkit (Playwright WebKit). Each journey was run once per engine with `GNOMON_ENGINES=<engine>`, no retries.

| Criterion | Result | Evidence |
|---|---|---|
| J1 horizontal dial for a place to a tiled PDF (A4, A3, Letter), real file downloaded in the browser | PASS (3 of 3 engines) | `apps/web/e2e/journey-1-horizontal-pdf.spec.ts`. Lyon 45.764 N 4.8357 E, 520 x 380 mm plate. A4 6 sheets, A3 4 sheets, Letter 6 sheets, PDF, SVG and DXF saved in `docs/gates/gate3-artifacts/<engine>/`. End screenshots `docs/screenshots/journey-1-<engine>.png`. The page IR is compared with the Node recomputation by canonical bytes: everything but numbers is byte identical, numbers differ by at most 3.13e-13 mm (Chromium 125 numbers, WebKit 121, Firefox 28 of 54 entities) and are asserted within 1e-9 mm; `journey-1-ir-compare.spec.ts` proves the comparison fails on a changed id, provenance, length or number. |
| J2 declining wall dial with analemmas and daylight-saving numerals to DXF | PASS (3 of 3 engines, rerun 2026-12-13 01:20 on a fresh production build) | `journey-2-declining-dxf.spec.ts`. Paris, wall declination 25 deg (normal azimuth 205), analemmas on, civil time, daylight saving on, Roman numerals on, DXF downloaded: R12 AC1009, INSUNITS 4, layers 0 HOURS DECLINATION ANALEMMA FURNITURE TEXT CUT ENGRAVE, 44 entities, 4 analemma entities, worst coordinate error against the IR within 1e-4 mm (limit). Numerals: the test computes the expected civil hour of every numeral from Intl alone (zone offsets of the epoch year give the standard meridian and the summer shift of 1 h; c(t) = t - (lon - zm)/15 + d, rounded half up) and compares it with the numerals of the page IR: X to XIX for the lines at 8 to 17 h apparent (apparent noon reads XIV), against VIII to XVII with the option off (asserted different). The civil analemma geometry also changes with the option (asserted). Screenshots `journey-2-<engine>.png`. |
| J3 shared link reproduces an identical IR | PASS (3 of 3 engines) | `journey-3-shared-link.spec.ts`. Context A builds a dial and copies the link (clipboard content compared on Chromium). Context B, a fresh browser context, opens the link: document equal, canonical IR (`canonicalStringify`) identical byte for byte, 45 entities. A recomputation in Node from the fragment (`decodeShare` and `render`) agrees to 5.68e-14 mm but is not byte-identical to the browser (annotation `Node recomputation identical byte for byte: false`). SVG (15,988 bytes) and DXF (28,733 bytes) exported from A, from B and from C (the link opened verbatim with no test hook) are byte-identical. SVG from the three engines agree within 1e-4 mm (`gate3-scale.test.ts`). Screenshots `journey-3-<engine>.png`. |
| J4 offline reload | PASS (3 of 3 engines) | `journey-4-offline.spec.ts`. The page is loaded once, the service worker controls it and the cache holds the shell (11 or 12 entries), the context goes offline, the page reloads, a dial is built and PDF (4 sheets, 14,869 bytes), SVG and DXF are exported offline; the ruler of the offline PDF is 100.00 mm; the lazily loaded 3D tab shows a canvas; no request left the origin, checked with `page.on('request')` and `requestfailed` against the app origin (0 external attempts on 3 of 3 engines; `journey-4-network-guard.spec.ts` proves the check flags an external fetch, online and offline). Also `e2e/module-offline.spec.ts` on 4173, 3 of 3 engines. Screenshots `journey-4-<engine>.png`, `module-offline-reload-<engine>.png`. |
| J5 the whole flow in French | PASS (3 of 3 engines) | `journey-5-french.spec.ts`. fr-FR browser, start screen to PDF through the seven steps, then both 3D and watch tabs, a provenance card, the Documents and About dialogs and every expert tab. The step title, intro, next and back buttons and export labels equal the French catalogue; 3,709 (Chromium) and 3,717 (Firefox, WebKit) visible strings were compared with the English catalogue: 0 English leaks. A canary check shows the detector flags English text. The unit tests also fail a French catalogue value identical to the English one (outside a short reasoned allowlist) and a French value that reads as English. The PDF text read with `pdftotext` carries the French ruler, scale and sheet labels and no English ones. Screenshots `journey-5-<engine>.png`. |
| SCALE ruler 100.00 +- 0.05 mm, coordinates within 1e-4 mm, tiles reassemble within 0.1 mm | PASS | `tools/validation/src/gate3-scale.test.ts` (16 tests) re-measures the stored files of every engine. Ruler baseline by pdfjs: error at most 1.42e-5 mm. Ruler outer ticks measured on a 600 dpi poppler raster: 99.9913 mm (error 0.0087 mm, limit 0.05). Labels "10" and "90" read by `pdftotext -bbox`: 80 mm apart within 1.89e-5 mm. PDF against IR: 4.05e-5 mm (pdfjs reads Float32). Sheet reassembly: 3.12e-5 mm. SVG against IR: 6.30e-5 mm. DXF against IR: 6.33e-7 mm (J1) and 6.82e-7 mm (J2). All 16 sheets per engine (A4 6, A3 4, Letter 6) and the 4 sheets of the offline PDF checked. Instrument checks: a coordinate moved by 0.001 mm is flagged in SVG and DXF, and a PDF scaled by 0.998 reads 99.8 mm with pdfjs and with the poppler raster. Limits unchanged (`SCALE_LIMITS`). |
| INTERACTIONS print-ready PDF in at most 12 | PASS | `feature-guided.spec.ts`, interactions counted from real DOM events: 10 for the full walkthrough with a wall choice, 4 for the shortest path (two entries, jump to the export step, download). Same on the three engines. |
| REDRAW drag redraw p95 at most 20 ms | PASS | `feature-view2d.spec.ts` in a real Chromium: p50 0.50 ms, p95 0.70 ms over 100 drags (edit to committed DOM). `apps/web/src/view2d/drag.perf.test.tsx` (jsdom, real render and commit), four documents: p95 between 0.46 and 4.47 ms over 140 drags each. Firefox and WebKit: the spec skips them ("timing is measured on Chromium"), so not measured there. |
| LCP at most 2.5 s on the mid-range profile | PASS (Chromium only) | `feature-perf.spec.ts`: CDP CPU throttle x4, 1.6 Mbps, 150 ms RTT, median of 3 cold loads: 1,412 ms (1,404, 1,412, 1,424). The spec needs the Chromium DevTools protocol, so Firefox and WebKit are skipped. The same spec shows that no request leaves the origin. |
| BUNDLE initial JavaScript at most 350 kB gzipped, 3D and maps lazy | PASS | `apps/web/src/testing/bundle.budget.test.ts` (run from the repository root): initial graph `assets/index-Cl4Jc2yO.js` 183.7 kB gzipped (567 kB raw), total 183.7 kB; three.js is in a lazy chunk and not in the initial graph; the 3D and offline modules are separate chunks that the first screen does not preload; no external origin is referenced. There are no maps yet (Phase 4). |
| A11Y no serious or critical issue | PASS | `feature-a11y-i18n.spec.ts` with axe-core on 8 states (guided place step, expert place, lines and export tabs, Documents dialog, About dialog, French guided preview, night shadow state) plus landmarks, skip link, accessible names, 200 percent text zoom, focus ring, 15 px body text, reduced motion, keyboard-only flow and live regions. 17 tests pass on Chromium, Firefox and WebKit. |
| I18N every string externalised, pseudo-locale, right to left | PASS | `apps/web/src/i18n/i18n.test.ts` (22 tests: same keys in English and French, same placeholders, no empty string or em dash, no raw string literal in components, module fragments, French leak detector with proof it fails on leaks). `feature-a11y-i18n.spec.ts`: pseudo-locale en-XA expands every string and nothing is cut off; the RTL flag mirrors the layout with logical properties and keeps the dial unmirrored; French persists and the dial text follows. |
| CONSOLE no console errors | PASS | Every journey fails on a console error or page error: none on 15 runs. The feature spec "a console without errors" and the documents spec pass on all engines. Listed but not counted: GPU driver notes from headless Chromium ("GL Driver Message ... GPU stall") and, on Firefox only, two "WebGL context was lost" warnings after the 3D tab is opened (software WebGL, recorded in the J4 and J5 annotations). |
| TRACER desktop tracer bullet on three operating systems | DEFERRED | Deferred by `docs/OVERNIGHT_ORDER.md` section 2.4 (not tonight). Not run, no number. |
| [owner] print one dial, check the ruler (200 mm within +-0.5 mm), assemble it; sunny-day comparison with true solar time | OWNER ACTION | Listed in `docs/MORNING_REVIEW.md` under Gate 3. Needs a printer and the sun. The files to print are `docs/gates/gate3-artifacts/chromium/j1-A4.pdf` (or the one you export yourself). |
| [owner] one person who has never made a dial completes the first journey unaided in under two minutes | OWNER ACTION | Listed in `docs/MORNING_REVIEW.md` under Gate 3. The scripted shortest path is 4 interactions and a full walkthrough is 10. |

Whole-repository checks at the end of this step (2026-12-13): `pnpm lint` clean, `pnpm typecheck` clean (8 workspaces), `pnpm exec vitest run` 821 tests in 67 files, all passing (run twice, before and after the journeys rewrote the stored artifacts). Feature specs on `core.config.ts` (own build, port 4175): Chromium 54 of 54, Firefox 52 passed and 2 skipped, WebKit 52 passed and 2 skipped (158 passed, 4 skipped; the skips are the Chromium-only LCP and drag timing specs, skipped by their own code).

A self-audit of this gate is in `docs/gates/GATE-3-AUDIT.md`. It confirms the scale and J3 results and lists weaknesses in the J5 language detector and in the J4 external-request assertion (see its defect list); they do not change a verdict in the table above but they limit what J5 and J4 prove.

## Final full run (2026-12-13, 00:42 to 00:47)

| Run | Command | Result |
|---|---|---|
| Types | `pnpm typecheck` | clean, 8 workspaces |
| Lint | `pnpm lint` | clean |
| Unit and integration | `pnpm exec vitest run` | 76 files, 1,008 tests, all pass (2026-12-13 01:25, after the artifacts were regenerated) |
| Production build | `pnpm --filter @gnomon/web build` | built |
| Journeys, Chromium | `GNOMON_ENGINES=chromium ... -c e2e/journey.config.ts` | 5 of 5 pass |
| Journeys, Firefox | same with `firefox` | 5 of 5 pass |
| Journeys, WebKit | same with `webkit` | 5 of 5 pass |
| Feature specs, 3 engines | `GNOMON_ENGINES=chromium,firefox,webkit ... -c e2e/core.config.ts` | 158 passed, 4 skipped (Chromium-only LCP and drag specs on Firefox and WebKit), 0 failed |
| Skeleton and offline reload on `dist`, 3 engines | `GNOMON_ENGINES=chromium,firefox,webkit ... -c playwright.config.ts skeleton module-offline` | 6 of 6 pass |

No spec, selector or timeout was changed in this run and no application file was edited: nothing failed. Ruler error on the 600 dpi raster 0.0087 mm, pdfjs baseline error 1.42e-5 mm, PDF against IR at most 4.05e-5 mm, reassembly at most 3.12e-5 mm, SVG against IR 6.30e-5 mm, DXF against IR 6.33e-7 mm, identical on the three engines (`docs/gates/gate3-artifacts/<engine>/j1-scale-truth.json`). The 15 journey screenshots are in `docs/screenshots/journey-<n>-<engine>.png`. No server started in this run is still running.

## Rerun after the kernel changes (2026-12-13 01:20 to 01:30)

The numeral change made the stored artifacts stale (8 failures in `tools/validation/src/gate3-scale.test.ts`). The previous artifacts were copied to `docs/gates/archive-gate3-artifacts-20261213-0121/` and regenerated: `pnpm --filter @gnomon/web build`, then the five journeys (7 specs with the two proof specs) once per engine with `GNOMON_ENGINES=<engine> pnpm exec playwright test -c e2e/journey.config.ts`: Chromium 7 of 7, Firefox 7 of 7, WebKit 7 of 7. `gate3-scale.test.ts` 16 of 16 without any edit to the test. Feature specs, `GNOMON_ENGINES=chromium,firefox,webkit pnpm exec playwright test -c e2e/core.config.ts`: 212 passed, 4 skipped (Chromium-only LCP and drag timing), 0 failed, run twice in a row; plus the skeleton and offline specs on `dist` (6 of 6). Whole repository: `pnpm lint` clean, `pnpm typecheck` clean, `pnpm exec vitest run` 76 files, 1,008 tests, all pass. The 9 failures of `feature-a11y-i18n.spec.ts` seen by the web integration agent in a full run did not reproduce (see `docs/STATE.md`).

## Deviations and known issues

1. **Daylight saving and numerals (J2), resolved after this report was first written.** The first version of this gate found that `time.daylightSaving` changed only the civil analemmas and reported J2 as PARTIAL. The kernel now numbers the straight hour lines of a civil dial with the civil clock hour when daylight saving is on (conventions.md section 7); positions never change. J2 asserts the new rule with an expectation computed in the test. The owner is still asked to confirm that this is the wanted reading (`docs/MORNING_REVIEW.md`).
2. **Byte identity across V8 builds.** The Drawing IR computed by the page and by Node (both V8) is the same within 5.7e-14 mm, not byte for byte; the two browser contexts of one engine are byte-identical. The comparison that is asserted is the one that matters for the link (A against B in the same engine, plus exports of A, B and C); the Node recomputation is asserted within 1e-9 mm.
3. **Timing on one engine.** LCP (needs CDP) and the real-browser drag timing exist only for Chromium in the existing specs. The jsdom drag test runs everywhere vitest runs.
4. **Scale truth on one set of dials.** The measured files are a Lyon horizontal dial in three paper sizes, plus the offline PDF of a Reykjavik vertical direct dial for the ruler. Other dial types are covered by the Phase 2 and exporter tests, not by this gate.
5. **Time zone and paper.** The journeys run with locale en-GB (A4 default) or fr-FR and time zone Europe/Paris. A Letter default for en-US and en-CA browsers is covered by `feature-exports.spec.ts`, not by a journey.
6. **Concurrent UX edits.** While the journeys were written another agent changed `apps/web/src`. One of its intermediate states had a runtime error in the Watch tab (`localiseVars is not defined` in `ViewTabs.tsx`); it was gone in the next build and the final build has no console error. J5 opens the Watch tab and would catch a return.
7. **Headless GPU.** The 3D view was only exercised with software WebGL; Firefox prints a "WebGL context was lost" warning there. See the owner item in `docs/MORNING_REVIEW.md` (real GPU).

## Decisions taken since the last gate

All in `docs/DECISIONS.md`, entries dated 2026-12-13 that start with "Gate 3 journeys". In short: the independent readers live in `tools/validation/src/gate3-parsers.ts`; downloaded files are stored per engine under `docs/gates/gate3-artifacts/` and re-measured by `tools/validation/src/gate3-scale.test.ts`; journeys use their own config, private build folder and `vite preview --bypass-lock`; J3 reads the IR through the `?test=1` hook added by an init script while the link stays verbatim; the J2 daylight-saving expectation; GPU driver notes are not counted as console output; J2 is reported PARTIAL.

## Decisions needed from the owner

1. Daylight saving and numerals (deviation 1): confirm that the rule now implemented (civil clock hour of a mean Sun, positions unchanged; an uncorrected Paris dial labels apparent noon XIV) is the wanted reading of "daylight-saving numerals".

## Risks for the next phase

- `docs/gates/gate3-artifacts/` (1.0 MB) is regenerated by the journeys and a regeneration after a kernel change will change the stored files; the vitest check recomputes the IR from the stored document, so a stale artifact fails it until the journeys are rerun.
- The first-time-user criterion and the print check have not been done by a person; the 10 and 4 interaction counts say nothing about readability of the steps.
- Phase 4 adds maps and sensors; the bundle test has to keep proving that they load lazily.

## Try it yourself (five minutes)

1. From the repository root: `pnpm install`, then `pnpm --filter @gnomon/web build` and `pnpm --filter @gnomon/web serve`, and open http://127.0.0.1:4173/ in Chrome, Firefox or Safari.
2. Type `45.764 N` and `4.8357 E`, press Next, choose Horizontal, press Next, then use the step buttons to reach Export. Count your clicks.
3. Choose A4, press "Download PDF (true scale)". Open the PDF: every sheet has a ruler, 100 mm between the outer ticks. Print at 100 percent and measure it.
4. Open Documents, press "Copy link", open the link in a private window: the same dial appears.
5. Switch the language to French: the whole interface changes; export again and read the French labels on the sheets.
6. Turn the network off (browser developer tools or aeroplane mode), reload, build another dial: it still works.
7. Run the proofs: `cd apps/web && GNOMON_ENGINES=chromium pnpm exec playwright test -c e2e/journey.config.ts` (also `firefox` and `webkit`), then `pnpm exec vitest run tools/validation/src/gate3-scale.test.ts` from the root.

Exact commands used for this report, all from `apps/web` unless noted:

- Journeys (one engine per run): `GNOMON_ENGINES=chromium pnpm exec playwright test -c e2e/journey.config.ts` (same with `firefox`, `webkit`). The config builds into `node_modules/.cache/gnomon-journey` and serves on 4173 with `vite preview --bypass-lock`, or reuses a server already running there.
- Offline spec on 4173: `GNOMON_ENGINES=firefox pnpm exec playwright test -c playwright.config.ts module-offline`.
- Feature specs (interactions, LCP, drag, axe, pseudo-locale, RTL, console): `GNOMON_ENGINES=chromium,firefox,webkit pnpm exec playwright test -c e2e/core.config.ts` (builds and serves on 4175).
- Scale truth, bundle budget, i18n, jsdom drag, everything else, from the repository root: `pnpm exec vitest run`; `pnpm lint`; `pnpm typecheck`.
- Poppler 26.02 (`pdftotext`, `pdftoppm`) must be on the path for the scale test and J5 (Homebrew: `brew install poppler`).

## Owner actions still outstanding

- Print one dial, measure the ruler (200 mm over two sheets within +-0.5 mm), assemble it; on the first sunny day compare it with true solar time (target within 2 minutes) and log the result before Gate 5.
- Have one person who has never made a dial complete the first journey unaided in under two minutes.
- Confirm the daylight-saving numeral rule (deviation 1).
- The desktop tracer bullet on macOS, Windows and Linux is still to be run.

## Notes added by the honesty pass (2026-12-13 about 02:00)

- Figures in this report are snapshots from the times stated in each section. The test counts differ between sections (821 tests, then 1,008) because they were taken at different times; a later run on 2026-12-13 counted 1,023 tests. Only the latest figures are current.
- The initial JavaScript figure of 183.7 kB gzipped belongs to the journey build of 00:43. A `pnpm build` at 02:00 reports `dist/assets/index-BpLSbBqq.js` at 215.41 kB gzipped, still under the 350 kB limit, which `bundle.budget.test.ts` enforces.
- The drag timing in the REDRAW row was measured without instrumentation. Under `vitest --coverage` the jsdom drag test for the Lyon civil-time dial measured a p95 of 22.2 ms (limit 20) and failed; run alone without coverage it passes. Coverage instrumentation slows the code, so that failure is not a measure of the application, and it is not counted as a defect. See `docs/gates/COVERAGE.md`.
- The Firefox and WebKit runs are headless Playwright builds with software rendering. "Passes on three engines" means those builds, not the browsers installed on the owner's machine.
