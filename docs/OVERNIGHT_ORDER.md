# Overnight run order

Read this order first. The long-term master plan follows below the line `=== MASTER PLAN ===`.

The owner is away and will not answer anything during this run. This order governs this run only. Where it disagrees with the master plan, this order wins. It is the owner's written approval for the changes listed here and for no others. It expires when the run ends; the master plan then applies in full, starting with the owner's review of what you did.

**Time budget: 8 hours from the moment you start.**

## 1. Objective

When the run ends, `main` holds a web application that starts on localhost and lets a person design a correct plane sundial for any place and any wall, watch its shadow move, and export it at true scale. That is the scope of Phases 1 to 3 of the master plan. The rest of the plan waits for later runs.

## 2. What is different tonight

1. **Never ask, never wait.** Do not ask the owner anything and do not wait for approval. For the decisions of section 9, adopt the stated defaults. For every other choice, decide, log it in `docs/DECISIONS.md` and continue. When a gate is met, write its report with the verdict `SELF-CERTIFIED, PENDING OWNER REVIEW` and go straight on. Copy every `[owner]` item to `docs/MORNING_REVIEW.md` and go on. Section 10 is replaced by this order: save the text below the separator verbatim as `docs/MASTER_PLAN.md`, save this order as `docs/OVERNIGHT_ORDER.md`, write the one-page restatement into `docs/STATE.md`, and start.
2. **Local only.** No deployment, domain, account, paid service, API key, telemetry, package publication or push to a remote. Where the definition of done asks for a production deployment and a smoke test, build for production, serve that build locally and run the end-to-end suite against it. Use a local git repository and create one if needed. Stay inside the repository folder, never use administrator rights, and never run a destructive command outside the folder.
3. **Phase 0 in 45 minutes at most.** Scaffold the monorepo, write `docs/conventions.md` in full (sign conventions are where dials go wrong, so do not shorten it), and record each stack decision as a one-paragraph decision record. Take section 2 as the landscape and do no competitor research. Skip the PRD, the capability matrix, the scorecard, the risk register and preview deployments.
4. **Not tonight.** The desktop tracer bullet. Cloud features. Anything that needs a key: for places, offer typed coordinates and browser geolocation, with the time zone pre-filled from the browser and editable from the IANA list, and add a list of cities only if you can fetch an openly licensed gazetteer. Everything in Phases 4 to 11 except the items named in section 3 of this order.
5. **Reference data.** Use JPL Horizons if you can reach it. If you cannot, validate the astronomy against the astronomy-engine package and any other independent reference you can really fetch, apply a threshold of 1′ where that package is the only reference, and mark the criterion `PROVISIONAL`. Never invent or recall reference values.
6. **Deferred criteria.** The numerical criteria of Gates 1 to 3 stand. Mutation testing is deferred. Measure and report coverage, but do not spend the night raising it. Run the browser journeys on every engine that installs without administrator rights, and say which ones ran. The independent audit of a gate report becomes a self-audit from the repository state.
7. **Code before documents.** The only documents required tonight are the conventions, the decision log, the state file, the reports for Gates 1 to 3 and the final report. A ten-line plan per step in `docs/STATE.md` replaces the per-phase plan files.

## 3. Order of work: always keep a running app

The run can end at any moment: a usage limit, a crash, a full context. So from the end of step 1 onward, `main` always holds an application that starts and works, and every commit keeps it that way.

1. **Walking skeleton, within the first hour.** Phase 0 as shortened above, then the thinnest end-to-end path: a first Sun position, a horizontal dial for a default place, drawn as SVG in the browser on localhost. Commit.
2. **Astronomy kernel**, to Gate 1.
3. **Plane-dial kernel and Drawing IR**, to Gate 2.
4. **The Phase 3 application**, in this order: the expert panel with the live 2D view; place and orientation inputs; every Phase 2 line family switchable; the time scrubber and the "now" shadow; exports (true-scale tiled PDF, SVG, DXF, CSV); save, open, share by link, undo; the guided flow; the build-and-install sheet; the "why does my dial disagree with my watch?" panel; English and French; the basic 3D view; the example gallery; offline use.
5. **Gate 3 journeys** against the local production build, with a screenshot of each saved in `docs/screenshots/`.

If time remains, and only while everything above is green, continue in this order, each item with its oracle test: the horizontal analemmatic dial; the shadow-point orientation solver of Phase 4 (a); the shepherd's dial; the horizontal bifilar dial; the equatorial ring. Then stop adding and harden the tests.

## 4. Clock

Read the system clock when you start and write the start time in `docs/STATE.md`. Check the clock at every commit. At 80% of the time budget, stop adding features whatever the state: make everything green, then write the final report. Do not run past the budget.

## 5. Rules for running unattended

- Commit after every green slice with a clear message. Update `docs/STATE.md` at each commit, so that a new session given only the words `continue the overnight run` resumes without loss.
- Use the non-interactive form of every command. Run servers and watchers in the background so that they never block you.
- If something stays blocked for 20 minutes (a dependency that will not install, a service you cannot reach), note it for the final report, take the next-best route and move on.
- A failing test is never fixed by weakening or deleting it. If you cannot make a criterion pass, quarantine the test visibly, mark the criterion FAIL in the gate report with what you tried, and move on to work that does not depend on it.

## 6. What the owner finds at the end

`MORNING_REPORT.md` at the repository root, written last:

1. How to run it: the exact commands to install, start the dev server, build and serve the production build, and run the tests; the URL; the required runtime version.
2. What works, each item with the test or screenshot from this run that shows it. What is partial. What is missing.
3. Gates 1 to 3: each criterion PASS, FAIL, PROVISIONAL or DEFERRED, with its evidence.
4. Decisions taken on the owner's behalf.
5. Owner checks waiting, from `docs/MORNING_REVIEW.md`.
6. Known bugs, most serious first.
7. What the next run should do.

Say that something works only if a test that ran during this run, or a screenshot taken during it, shows it. If the environment lets a process outlive the session, leave the dev server running and say so in the report, but do not count on it.
