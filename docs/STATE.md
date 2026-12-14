# STATE (rolling handoff)

The product is named AdLucem since 2026-12-13. Older gate reports under docs/gates/ and the order and plan records use the former name Gnomon.

Resume rule: a new session given only the words `continue the overnight run` reads `docs/OVERNIGHT_ORDER.md`, `docs/MASTER_PLAN.md`, this file and `docs/DECISIONS.md`, then continues from "Next" below.

## Clock

- Run started: 2026-12-12 22:59:06 CET (epoch 1797112746). Budget 8 h, so hard end 2026-12-13 06:59 CET.
- 80% mark (stop adding features, make green, write final report): 2026-12-13 03:47 CET.

## Restatement (one page)

**Mission, in my words.** Build AdLucem (formerly the working codename Gnomon), a local-first web application in which a person designs a correct plane sundial for any place and any wall, sees the shadow move, and exports a true-scale drawing. Tonight covers Phases 1 to 3 of the master plan: an astronomy kernel with a known error, a plane-dial kernel proven against classical formulas with one Drawing IR in millimetres, and the web application on top. Everything runs on localhost, nothing leaves the machine.

**Three risks I consider most serious.**
1. Sign and frame conventions (azimuth origin, wall declination, hemisphere, hour-angle direction). A single flipped sign yields a dial that looks plausible and is wrong. Mitigation: `docs/conventions.md` written first, oracles written independently of the implementation, physical ray-casting cross-checks, southern-hemisphere and mirror property tests.
2. Reference data. The astronomy gates need independent references (JPL Horizons) and openly licensed series data, which must be fetched and not recalled. Mitigation: fixtures fetched with provenance; if a source is unreachable the criterion is marked PROVISIONAL.
3. Scope against the clock. The Phase 3 feature list is long for one night. Mitigation: a running app on `main` from the first hour, vertical slices, a hard 80% cut-off, honest PASS / FAIL / PARTIAL marking in the reports.

**Section 9 decisions (adopted defaults).** Name: the codename Gnomon was kept at the time; the product was renamed AdLucem on 2026-12-13. Licence: undecided, permissive dependencies only, nothing published. Cloud: none. Persona: beginner, experts never blocked. Languages: English and French. Kernel language: TypeScript. Paid services: none. Thresholds: stand as written.

## Phase 0 and step plan (ten lines)

1. Scaffold the monorepo (pnpm workspaces, strict TypeScript, Vitest, fast-check, Playwright, Vite and React). Done when `pnpm test` and `pnpm build` pass.
2. Conventions and decision records. Written before kernel code.
3. Walking skeleton: low-precision Sun, horizontal dial, SVG in the browser. Commit.
4. Astronomy kernel to Gate 1 (parallel agent, own package and `tools/validation`).
5. Plane-dial kernel, document schema and Drawing IR to Gate 2 (parallel agents, own packages).
6. Exporters (SVG, DXF, tiled PDF, CSV) against the IR contract (parallel agent).
7. Phase 3 application in the order of section 3 of the overnight order.
8. Gate 3 journeys against the local production build, screenshots in `docs/screenshots/`.
9. Extras only while green: analemmatic, shadow-point solver, shepherd's dial, bifilar, equatorial ring.
10. Harden, final report `MORNING_REPORT.md`.

## Current status

(updated at each commit, newest first)

- 2026-12-13 02:00 FINAL. Run complete; `MORNING_REPORT.md` written at the repository root. Full suite 81 files, 1035 tests green (01:52). Extras audited (`docs/gates/EXTRAS-AUDIT.md`), coverage in `docs/gates/COVERAGE.md`. Gates 1 to 3 SELF-CERTIFIED, PENDING OWNER REVIEW. Next run: see section 7 of the report.

- 2026-12-13 01:30 Gate 3 rerun after the kernel changes: J2 now asserts the civil-hour numerals (PASS), artifacts regenerated (old ones archived), journeys 7 of 7 on chromium, firefox, webkit, feature specs 212 passed and 4 skipped on 3 engines twice, lint and typecheck clean, vitest 1,008 passed. The 9 a11y-i18n failures seen in a full run did not reproduce.
- 2026-12-13 00:50 Gate 3 committed (journeys 15/15 on chromium, firefox, webkit; scale truth measured; J2 and J5 PARTIAL, audit defects D1 to D3). Running: extras workflow (equatorial preset, numeral placement, DST numerals fixes; test-quality fixes; analemmatic, solver, shepherd, bifilar, equatorial ring kernels; then web integration). Feature cut-off 03:47, then hardening and MORNING_REPORT.md.

- 2026-12-13 00:35 Committed: kernel (Gates 1 and 2 self-certified, audits done, hardening done), web application Phase 3 (core and modules, 786 unit tests green, lint and typecheck clean). Running: Gate 3 workflow (UX review, five journeys on chromium, firefox, webkit, final run and audit). Next after it: extras in the order of the overnight order (analemmatic, shadow-point solver, shepherd's dial, bifilar, equatorial ring), each with an oracle test; feature cut-off 03:47.

- 2026-12-12 23:30 Two workflows running in parallel: kernel (astro Gate 1, gnomonics+drawing Gate 2, document, exporters; then self-audits of Gates 1 and 2) and web (core app, feature modules). Skeleton, API contracts and Dial Document types committed. Agents do not commit; the orchestrator commits when typecheck, lint and tests are green.
- 2026-12-12 23:10 Walking skeleton committed (horizontal dial in browser, Playwright installed for chromium, firefox, webkit).

## Next

Wait for both workflows, commit when green, then: journeys (Gate 3), Gate 3 report, extras (analemmatic, shadow-point solver, shepherd's dial, bifilar, equatorial ring), hardening, MORNING_REPORT.md. Hard stop for features 03:47.

## Open questions

None for the owner during the run. Owner items go to `docs/MORNING_REVIEW.md`.

## Known issues

See section 6 of `MORNING_REPORT.md`.

## 2026-12-14 update
The web application was reworked after owner review (menus, introduction, (?) help, dial type in Expert, 3D ground and equatorial faces) and desktop builds were produced (apps/desktop, docs/RELEASE.md). The owner asked for the project to be published as an open source repository (MIT). Final checks of this date: typecheck and lint clean, 99 test files and 1289 tests passing, Playwright shell suite 74 of 74, journeys 7 of 7. Remaining items: docs/BACKLOG.md.

## 2026-12-14 (later): Spanish
Spanish added as a third interface and printed-text language (apps/web/src/i18n/es*.ts, module catalogues, dial document language `es`, PDF labels, installation sheet). Informal tu imperative; glossary in docs/conventions.md section 10. Journey J6 runs the whole flow in Spanish to a PDF. Phone top bar spacing fixed.

## 2026-12-14 (later): German and Italian, build parity
- Languages: de and it added like es (interface, printed text, PDF, installation sheet, module catalogues, schema). Language picker is now a row of codes EN FR ES DE IT (full name as tooltip and accessible name). German longitude: O is east, W is west (parseCoordinate takes oIsEast; formatCoordinate prints O/W for de).
- Parity of catalogues is checked by apps/web/src/i18n/lang.parity.test.ts (es, de, it). Journeys J7 (German) and J8 (Italian) run the whole flow to PDF.
- Web and desktop equivalence: .github/workflows/release.yml builds the desktop apps on macOS, Windows and Linux runners, launches each packed app once (ADLUCEM_SMOKE in apps/desktop/main.cjs) and checks the build stamp "version+commit" (shown in About, set by ADLUCEM_BUILD) before a v* tag publishes the release. Pages uses the same stamp.
- Native speaker review of Spanish, German and Italian: not done.

## Video tutorial (2026-12-14)

A 2 min 38 narrated tutorial of the launch state (no history) is published as release assets of v0.1.1 (`AdLucem-tutorial.mp4` with captions, `AdLucem-tutorial-clean.mp4` without) and linked from README.md and docs/GUIDE.md; the poster is `docs/images/tutorial.jpg`. Sources are kept locally and are not in the repository. It says nothing about the dial not yet being compared with a real printed dial; that statement stays in the README section "How reliable is it?".
