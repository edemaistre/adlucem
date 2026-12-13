# Gate 3 audit (self-audit from the repository state, 2026-12-13)

Scope: `apps/web/e2e/journey-*.spec.ts`, `journey-helpers.ts`, `tools/validation/src/gate3-parsers.ts`, the stored artifacts in `docs/gates/gate3-artifacts/`, read against `docs/MASTER_PLAN.md` Gate 3 and `docs/gates/GATE-3.md`. Neither the implementation nor any test was changed for this audit. All experiments ran on a scratch copy under the session scratchpad (sources copied, `node_modules` linked), never in the repository.

## Runs

- `pnpm typecheck`, `pnpm lint`: clean. `pnpm exec vitest run`: 67 files, 821 tests, pass (run before and after the journeys rewrote the artifacts).
- Journeys on `journey.config.ts`, one engine per run: chromium 5/5, firefox 5/5, webkit 5/5.
- Feature specs on `core.config.ts`, three engines: 158 passed, 4 skipped, 0 failed. Skeleton and offline specs on `dist`: 6/6.
- Nothing failed, so no test or app file was touched. No server is left running.

## Own re-measurement of a downloaded PDF

File: `docs/gates/gate3-artifacts/chromium/j1-A4.pdf` (6 sheets, downloaded by the browser in this run). I rendered sheets 1 and 2 with `pdftoppm -r 600 -gray` and measured with a 40-line Python script using the standard library only (`/private/tmp/claude-501/s/083823655272/scratchpad/audit/ruler.py`), which shares no code with `gate3-parsers.ts`.

- Ruler tick centroids (intensity weighted) of the three long ticks: pitch 49.996 mm and 49.996 mm, outer span 99.9913 mm. Error 0.0087 mm, under the 0.05 mm limit. This is the same number the report gives (99.9913 mm), obtained by a different code path.
- Ruler baseline run: 2368 px at 600 dpi, 100.245 mm. This is longer than 100 mm because the stroke has projecting end caps (about 0.12 mm each side, a 0.25 mm line). The baseline length is not the quantity the gate certifies (the tick centres are), and the report's baseline figure comes from the pdfjs line geometry, not from this raster. Not a defect, but anyone measuring the printed line edge to edge will read about 100.25 mm.
- A4 and Letter give the same 99.9913 mm; the pixel quantisation at 600 dpi is 0.042 mm, so the measurement agrees within one pixel.
- Conclusion: the ruler check is a genuine measurement of the downloaded file, not a hard-coded value. The reader code (`rulerFromPdfjs`, `rulerFromRaster`) takes the file path and the page size from the PDF, and `scaleViolations` compares with `SCALE_LIMITS`. The instrument checks in `gate3-scale.test.ts` (a PDF scaled by 0.998 reads 99.8 mm; a coordinate moved by 0.001 mm is flagged) show that it can fail.

## Journey by journey

- J1 (horizontal dial, three paper sizes): the PDFs are the real browser downloads, stored then measured; sheet counts are asserted to differ between A4 and A3 (tiling exercised). Weak spot: the page IR is compared with the Node IR only by entity count in the spec (byte equality is annotated, not asserted); the exact comparison of file against IR uses the page IR, so an error that sits inside the IR itself is a Gate 2 matter, not caught here. Acceptable for the stated criterion.
- J2 (declining wall, analemmas, DXF): the DXF is parsed by an own reader and compared with the IR (6.8e-7 mm). The "daylight-saving numerals" part of the wording is not true of the kernel; the spec asserts both the analemma change and the numeral invariance, so the PARTIAL verdict is honest. Fine.
- J3 (shared link): A is the `context` fixture page, B and C come from `browser.newContext(...)`, so they share no storage, service worker or cookies with A. B must show the "shared link is open" notice, so it really loaded from the fragment. `docB` equals `docA`, canonical IR bytes are equal, SVG and DXF of A, B and C are byte-identical, and the decoded fragment recomputed in Node matches within 1e-9 mm. It can fail: a document that did not survive encoding would break `toEqual(docA)`. Residual: B opens the link with `?test=1` injected through an init script; C opens it verbatim but only exports are compared for C. Also the link regex hard-codes port 4173. Verdict: independent contexts confirmed.
- J4 (offline): the service worker, the cache contents and the offline reload are asserted, and the exported PDF is read back. Weak spot D2 below.
- J5 (French): weak spot D1 below.

## Mutation experiments (scratch copy, French catalogue)

Scratch copy: sources of `apps` (with `apps/web/e2e`), `packages`, `tools`, copied to the scratchpad; the real `fr.ts` untouched.

1. `fr['export.pdf']` set to the English value, `fr['export.svg']` set to an English sentence that is not in the English catalogue: J5 fails, but only in its own canary line (`englishLeaks([T('en','export.pdf'), ...])` returns 2 instead of 3). That failure is incidental: the canary happens to use `export.pdf`.
2. Only `fr['export.svg']` set to "Save the SVG file now" (English words, not equal to any English value): J5 passes (1 of 1). The application then shows an English button in the French flow and the journey does not notice. `T('fr', ...)` reads the same mutated catalogue, so the `toHaveText` checks are tautological, and `englishLeaks` only matches strings equal to an English catalogue value.
3. Only `fr['guided.intro.lines']` set to the English value: J5 passes, and `i18n.test.ts` (16 tests) passes. `englishPatterns()` skips every key whose French and English values are equal, so a French entry that was copied from English is invisible.

So J5 detects an English string only when the English catalogue string is shown for a key where the two catalogues differ (for example a missing French key, or a component that reads `en` directly). It does not detect an English or untranslated value inside the French catalogue itself, which is the most likely way an English string leaks.

## Defects

D1 (J5 detector, medium). A French catalogue value that is English text, or a copy of the English value, passes J5 and the i18n unit tests (experiments 2 and 3). The "0 English leaks" figure in `GATE-3.md` therefore proves that no English-catalogue string appears where the French one differs, not that every visible string is French. Suggested fix, not applied: in `journey-helpers.ts` flag visible strings that equal an English value when the French value is identical and longer than a few characters unless listed in an allow-list (proper nouns, units), and read the catalogue expectations from a frozen copy of French strings or add a unit test that lists keys with `fr === en`.

D2 (J4, low). `outsideRequests` is filled from `requestfinished` while the context is offline. A request to an external origin cannot finish offline (it fails), so the assertion `expect(outsideRequests).toEqual([])` cannot fail. The claim "no request left the origin" is supported by the online check in `feature-perf.spec.ts`, not by J4. Suggested fix: also listen to `requestfailed` and `request` and filter the origin.

D3 (J1, low). Page IR against Node IR is asserted by entity count only (`expect(pageIr.entities.length).toBe(nodeIr.entities.length)`); the byte comparison is reported as an annotation. J3 asserts the 1e-9 mm comparison, so the gap is covered for the dial of J3 only.

D4 (scale, informational). A raster baseline read edge to edge is 100.245 mm because of the stroke caps (see above). The gate criterion is the tick distance (99.9913 mm); the owner printing the PDF should measure between tick centres, as the PDF text says ("between the outer ticks"), not the line ends. The journeys use fr-FR and en-GB only; the 4-sheet offline PDF is measured by pdfjs alone (0.05 mm limit), not by raster.

D5 (timing, already reported). LCP and real-browser drag timing are Chromium only (4 skipped specs on Firefox and WebKit). The daylight-saving numeral behaviour is a kernel question awaiting the owner. The desktop tracer bullet and the two owner checks are not done.

No kernel bug was found. No application bug was found in this run.

## Verdict per criterion (own)

| Criterion | Own verdict | Note |
|---|---|---|
| J1 | PASS | measured by me on the downloaded A4 PDF, 99.9913 mm |
| J2 | PARTIAL | agrees with the report: the numeral part of the wording is not true of the kernel |
| J3 | PASS | independent contexts confirmed |
| J4 | PASS with D2 | offline reload, cache and export are real; the no-external-request assertion is weak |
| J5 | PASS with D1 | flow in French is real, the leak detector misses mutated catalogue values |
| SCALE | PASS | re-measured |
| INTERACTIONS, REDRAW, LCP, BUNDLE, A11Y, I18N, CONSOLE | PASS (REDRAW and LCP on Chromium only) | runs green in this run; I did not re-derive these independently |
| TRACER | DEFERRED | by the overnight order |
| Owner items | OWNER ACTION | print check, first-time user |

## Changes after the audit

Dated 2026-12-13. Only test code changed; no application source was edited.

- D1 fixed. `apps/web/e2e/language-check.ts` holds a pure detector. (1) For every key of the merged catalogue (core plus install, view3d, watch), a French value equal to the English value fails unless the value is only digits, symbols, placeholders or the words PDF, DXF, CSV, SVG, JSON, Gnomon, paper names and units, or the key is on `IDENTICAL_KEY_ALLOWLIST` (each entry has a reason). The repository had 42 such keys, all French words spelled like the English one (Latitude, Longitude, Rectangle, Ellipse, Notes, Export, Documents, Version, Licence, Interface, Cancer, and so on), two language names, and symbols (3D, NE, SE, duration formats); they are on the allowlist, so a new identical value fails. (2) A language heuristic: a value of more than three words with no French stop word, no accented letter and at least two English stop words fails. Both checks run in `apps/web/src/i18n/i18n.test.ts` on the catalogue (no leak found) and on leaked input (an English value copied into French, an English sentence that differs from the English value): the tests expect failures there. A test also fails if an allowlist entry goes stale. Measured limit: the heuristic flags 132 of the 199 English catalogue values of more than three words (66 percent); a short English phrase or one containing a French stop word such as "a" or "en" passes it, which is why the identical-value check is the main one. The J5 text comparison against the English catalogue is unchanged. The journey count of J5 strings is unchanged.
- D2 fixed. `apps/web/e2e/network-watch.ts` records every request with `page.on('request')` and every failure with `page.on('requestfailed')` and flags any http, https, ws or wss URL whose origin is not the app origin. J4 uses it from before the offline reload to the end. `journey-4-network-guard.spec.ts` issues a fetch to a `.invalid` host from `page.evaluate`, online and offline, and expects the helper to flag both; it passes on chromium, firefox and webkit. J4 result: 0 external attempts, 0 failures, on 3 of 3 engines.
- D3 fixed. J1 compares the page IR with the Node recomputation by canonical bytes first, then with `apps/web/e2e/ir-compare.ts`: any difference other than a number against a number fails, and numbers must be within 1e-9 mm. The bytes are not identical: Chromium differs in 125 numbers (entities 31 to 33, the analemma curves), WebKit in 121 and Firefox in 28 of 54 entities, the largest gap 3.13e-13 mm (Chromium, WebKit) and 5.68e-14 mm (Firefox). Everything else, including ids, kinds, provenance and strings, is byte identical. The cause is last-digit differences between the browser engine and Node in the trigonometric and exponential functions the analemma path uses; I did not trace it to a single function. This is consistent with the 5.7e-14 mm figure in GATE-3.md known limit 2 (now 3.13e-13 mm on this dial). `journey-1-ir-compare.spec.ts` proves the comparison fails on a changed id, provenance, array length, dropped entity and a number beyond the bound.
- Re-run on a fresh production build, chromium, firefox and webkit: J1, J4, the two new proof specs, 12 of 12 pass. The J1 and J4 verdicts do not change; GATE-3.md rows J1, J4, J5 and I18N carry the new facts.

### Changes after the kernel changes (2026-12-13, numerals and daylight saving)

- J2 (`apps/web/e2e/journey-2-declining-dxf.spec.ts`) asserted that daylight saving leaves the numerals unchanged. The kernel rule changed (`docs/conventions.md` section 7, "Civil clock labels"). The assertion now computes the expected civil numeral of each hour line from Intl alone (zone offsets of the epoch year give the standard meridian and the summer shift; c(t) = t - (lon - zm)/15 + d, rounded half up, own Roman converter) and compares it with the page IR; with the option off the numerals must be the apparent hours and must differ from the option-on numerals. The analemma assertion is kept. J2 passes on 3 of 3 engines and its verdict becomes PASS.
- The stored artifacts were stale (8 failures in `gate3-scale.test.ts`, which recomputes the IR from the stored documents). The old artifacts were copied to `docs/gates/archive-gate3-artifacts-20261213-0121/`, the journeys were rerun on a fresh production build on the three engines, and `gate3-scale.test.ts` then passes 16 of 16. No test, threshold or expectation in `gate3-scale.test.ts` was edited: it recomputes from the stored document, so it did not hard-code the old numeral set.
- The audit verdict table above is from the audit time; J2 is now PASS as stated here.
