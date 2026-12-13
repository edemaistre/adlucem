# Extras audit (skeptical audit of the five instruments, 2026-12-13)

Scope: `packages/gnomonics/src/instruments/` (analemmatic, solver, shepherd, bifilar, equatorialRing), the tests that came with them, and the new `*.audit.test.ts` files added here. No implementation file was edited. All mutations ran in a scratch copy under the session scratchpad (sources copied, `node_modules` and the sibling packages linked), never in the repository.

## Verdicts

| Module | Verdict | One line |
|---|---|---|
| analemmatic | PASS | Oracle is an independent ray cast. Two real test gaps (month ticks, stake-out date table) closed. 1 equivalent mutant left. |
| shepherd | PASS | First review. Oracle is an independent ray cast, README convention checked with literal numbers. 6 of 12 mutants survived the original test, all killed now. No kernel defect found. |
| bifilar | PASS | Oracle is an independent ray cast. Hour-to-angle mapping, default declination set, defaults and numerals were unpinned (6 of 11 mutants survived), now pinned. |
| equatorialRing | PASS | Oracle is an independent ray cast. Date lines, merge rule and numerals were unpinned (3 of 12 survived), now pinned. |
| solver | PARTIAL | Strong tests (ray cast, astronomy-engine Sun, 10,000 trial coverage). Drawing geometry, the wall hemisphere and the published ellipse were unchecked (6 of 10 mutants survived), now pinned. Partial because the statistical tests and the unknown-height recovery use the kernel Sun, the same function as the implementation. |

PASS means: the oracle shares no geometry with the implementation, every mutant that changes the answer is killed, and the only survivors are equivalent mutants. PARTIAL means the same except for the limit stated.

## Method

1. Read each test for tautologies: an oracle built from the implementation, an expected value read back from the entity under test, an assertion that cannot fail.
2. Mutate the implementation in the scratch copy (sign flip, swapped axis, off by one hour or month, wrong hemisphere, wrong constant, wrong confidence level), run that module's tests, record KILLED or SURVIVED. A mutant that survived was then attacked with a new test, and the whole list re-run.
3. Shepherd read in full (module, README, test).
4. Coverage for the five directories with the repository config.

62 mutants in total. 24 survived the original tests (23 real gaps, 1 equivalent). After the new tests: 61 killed, 1 equivalent survivor.

Whole suite after the changes: `pnpm exec vitest run`, 81 files, 1035 tests, all passed (02:00 CET).

## New test files (added, nothing weakened or removed)

- `analemmatic/analemmatic.audit.test.ts` (3 tests)
- `shepherd/shepherd.audit.test.ts` (7 tests)
- `bifilar/bifilar.audit.test.ts` (5 tests)
- `equatorialRing/equatorialRing.audit.test.ts` (5 tests)
- `solver/solver.audit.test.ts` (7 tests)

The instruments directories went from 78 to 105 tests (11 files). The independent low-precision Sun used for the month checks is the Astronomical Almanac formula (about 0.01 deg), written in the test; tolerances are 0.2 to 0.3 deg where the kernel uses the leap-cycle mean or an instant other than noon, still far below what a month off by one costs (above 1 deg outside the solstices, and the label, ISO date and angle are checked together).

## Per module

### analemmatic

Tests read: the line oracle (shadow line of a vertical stick through the hour point), the tip oracle (g = a s_z / cos d), `simulateShadow`, the ellipse and date-scale checks. The Sun there is built by rotating the equatorial triad, a different construction from the closed form in the kernel. Not tautological. Weak spots found: the month ticks were compared only with the declination stored on themselves, the stake-out date table reused the kernel declinations, and the drawn ellipse was never checked in the southern hemisphere.

| Mutant | Original tests | Now |
|---|---|---|
| AN1 east-west flip of the hour point | killed | killed |
| AN2 wrong hemisphere (abs sin lat) in `hourPoint` | killed | killed |
| AN3 date scale tan to sin | killed | killed |
| AN4 date scale cos lat to sin lat | killed | killed |
| AN5 month ticks drawn for the next month | SURVIVED | killed |
| AN6 15 to 14 deg per hour | killed | killed |
| AN7 tip height times cos instead of divided | killed | killed |
| AN8 shadow direction sign | killed | killed |
| AN9 Sun vector y sign | killed | killed |
| AN10 foci c = sqrt(a^2 + b^2) | killed | killed |
| AN11 stake-out date y sign | SURVIVED | killed |
| AN12 stake-out hour for 24 - h | killed | killed |
| AN13 last hour excluded | killed | killed |
| AN14 solstice longitudes swapped | killed | killed |
| AN15 numeral of the wrong hour | killed | killed |
| AN16 drawn ellipse b taken as abs(sin lat) | SURVIVED | SURVIVED (equivalent) |
| AN17 date tick y sign | killed | killed |

AN16 is an equivalent mutant: the ellipse is sampled over the full parameter circle, so x(t) = a sin t, y(t) = b cos t with b and -b gives the same set of points (only the start vertex differs). The signed `b` that matters is used by the hour points, which AN2 and the new southern-hemisphere test cover.

### shepherd (first review)

Convention in the README, checked. Read from outside, x grows to the right, the outward azimuth at arc x is psi - x/R. Hand check: cylinder azimuth 0, left edge faces north; a viewer standing north of it faces south, and west is on the viewer's right; `unrollToCylinder` puts x = pi R / 2 at (-R, 0), west, and `pegAzimuth` there has sin = -1. New literal test pins this. Reading height z0 - l tan h: the shadow of a horizontal peg tip drops l tan h, so noon (highest Sun) is the lowest mark, equal hours before and after noon share a line, as the README states. Literal hand values added (latitude 45, equinox, l = 25, z0 = 120: noon y = 95, 9 h and 15 h y = 120 - 25 tan 30 deg, 6 h none) and both hemispheres (noon altitude 90 - |phi| + |delta| in the south).

Oracle: `rayCast` marches the Sun ray from the peg tip against the cylinder surface (x^2 + y^2 < R^2), then bisects; it uses no quadratic and no tangent, and unrolls the hit from the definition. Independent of the kernel formulas. It rewrites the Sun vector of conventions.md section 4, so a sign error in section 4 itself would not show here; the other oracles (analemmatic, bifilar, ring) build the Sun differently (equatorial triad, altitude and azimuth) and agree with the kernel, which cross-checks section 4.

Gaps found: the hour-line oracle read the hour angle back from the entity's own `provenance.hourAngleDeg`, so 14 deg per hour written consistently in the renderer would have passed; the column positions (x), the default month declinations, the afternoon label and the numerals were pinned by nothing but self-consistency.

| Mutant | Original tests | Now |
|---|---|---|
| SH1 sign in sin(phi) sin(delta) | killed | killed |
| SH2 shadow at z0 + l tan h | killed | killed |
| SH3 x/R sign in `pegAzimuth` | killed | killed |
| SH4 hour angle 15 to 14 deg per hour in the render | SURVIVED | killed |
| SH5 afternoon partner 24 - h to 23 - h in the label | SURVIVED | killed |
| SH6 default declination of the wrong month | SURVIVED | killed |
| SH7 columns at k W/n instead of (k + 0.5) W/n | SURVIVED | killed |
| SH8 reading inverse sign of sin delta | killed | killed |
| SH9 numeral 11-13 drawn as 11-23 | SURVIVED | killed |
| SH10 mark cut-off at half height | killed | killed |
| SH11 sign of the declination in the column provenance | SURVIVED | killed |
| SH12 first hour off by one | killed | killed |

Findings that are not defects, stated so nobody reads them as bugs. There are no date curves in this design: the date is the column, each column is a vertical line (the `declination` layer), so the "date curves" of the task wording are straight. The hour lines join the marks of one hour across the columns with straight segments; only the vertices on the column axes are physical readings (documented in the README and the decisions). Morning and afternoon of the same distance from noon are not distinguishable on the instrument (documented). Equation of time and civil time are not drawn (apparent time only).

### bifilar

Oracle: shadow points of the wires cast to the plane by the Sun ray, crossing of the two shadow lines, back-cast through both wires; Sun from a vector decomposition in the equatorial frame; plate axes built from the conventions text. Independent. Gap found: hour lines were tested against the crossing at `provenance.hourAngleDeg`, so the mapping hour to angle was unchecked (the classical analytic test did the same), and the zodiac declination list, the default minimum altitude, the 0.7 ratio of the non-equal arrangement and the numerals were only self-consistent.

| Mutant | Original tests | Now |
|---|---|---|
| BF1 14 deg per hour (render and provenance together) | SURVIVED | killed |
| BF2 sign of the read-back time in `simulateBifilar` | killed | killed |
| BF3 sign of the equation of time in the analemma | killed | killed |
| BF4 zodiac declinations built from 20 and 50 deg | SURVIVED | killed |
| BF5 default minimum Sun altitude 0.5 to 6 deg | SURVIVED | killed |
| BF6 numeral of the wrong hour | SURVIVED | killed |
| BF7 sign of h1 gy in the crossing | killed | killed |
| BF8 equal-spacing ratio |cos| instead of |sin| | killed | killed |
| BF9 ratio 0.7 to 0.9 for the non-equal arrangement | SURVIVED | killed |
| BF10 hour centre computed for the south pole | killed | killed |
| BF11 label of the hour line carries the wrong clock time | SURVIVED | killed |

New tests: `hourAngleDeg = (hours - 12) 15` on every line and numeral, vertices checked against the physical crossing at the stated hour, the noon line is the meridian, the afternoon line has the oracle hour angle +45 deg at 15 h, the seven declinations (-23.44, -20.151, -11.4723, 0, 11.4723, 20.151, 23.44, from asin(sin 23.44 sin L)), the 0.5 deg default through `declinationArc` at the equinox, wire bearings and height ratios of `classicalBifilar`.

### equatorialRing

Oracle: generic ray-cylinder quadratic from the rod or pinhole, Sun from altitude and azimuth, reader's view to read pattern coordinates; no frame or closed form of the kernel. The hour marks use `provenance.hours` and (h - 12) 15 deg, so the hour mapping is covered here. Gap found: the date lines were compared with the declination stored on the line itself, the merge rule was only exercised implicitly, and numerals were never read.

| Mutant | Original tests | Now |
|---|---|---|
| RG1 14 deg per hour | killed | killed |
| RG2 date lines for the next month | SURVIVED | killed |
| RG3 merge threshold 0.7 to 6 deg | SURVIVED | killed |
| RG4 hemisphere sign fixed to north | killed | killed |
| RG5 numeral shows hour + 1 | SURVIVED | killed |
| RG6 pinhole origin on the aperture instead of opposite | killed | killed |
| RG7 sign of the hour angle in `simulateEquatorialRingAt` | killed | killed |
| RG8 sign of the lit edge | killed | killed |
| RG9 slider height R tan d instead of 2 R tan d | killed | killed |
| RG10 sign of the equation of time in the analemma | killed | killed |
| RG11 pinhole arc 30 to 15 deg per hour | killed | killed |
| RG12 sign in the meridian axis of the ring frame | killed | killed |

New tests (rod in the south and pinhole in the north): each date line carries the declination of the 21st of the months in its label (almanac formula), the ISO date matches the first label month, all twelve months appear once, no merged group spans more than 0.7 deg (plus tolerance) and no two lines are closer than that, summer at the bottom in both hemispheres, numeral text equals the hour and stands on the x of its hour mark.

### solver

Oracle: physical ray cast on a plane built by Rodrigues rotation, astronomy-engine Sun for the known-height recovery run, a second solution method for the mirror root, 10,000 seeded trials for the 95 percent coverage. Not tautological. Gaps found: the drawn geometry (observed crosses, predicted tips, residual segments, day path, year figure) was only checked for invariants and determinism; the wall angles were checked only at a northern place; the published `confidence95` ellipse and the quoted 11.83 chi-squared value were not tested (the coverage test checks the covariance matrix, not the ellipse).

| Mutant | Original tests | Now |
|---|---|---|
| SV1 latitude sign in the Sun | killed | killed |
| SV2 sign in the plane axis map | killed | killed |
| SV3 ellipse level 0.95 to 0.90 | SURVIVED | killed |
| SV4 outlier probability 0.9973 to 0.95 | killed | killed |
| SV5 wall hemisphere fixed to north | SURVIVED | killed |
| SV6 variance 1.5 times too large | killed | killed |
| SV7 observed cross drawn with x and y swapped | SURVIVED | killed |
| SV8 day path computed for twice the gnomon height | SURVIVED | killed |
| SV9 predicted tip drawn with y sign flipped | SURVIVED | killed |
| SV10 year figure stepped in minutes instead of days | SURVIVED | killed |

New tests: wall angles at Sydney (normal azimuth 340 gives declination -20, reclination 15) and Lyon (200 gives +20), the crosses centred on each observation, predicted tips equal to the ray cast on the true plane, residual segments joining observed and predicted tips, every vertex of the day path and the year figure equal to a ray-cast tip at one of the stated instants, `chi2Quantile` equal to -2 ln(1 - p) for 2 dof (11.829 at 0.9973), `confidence95` semi-axes equal to sqrt(5.99146 times the eigenvalue) of the covariance block and the standard errors equal to the square roots of its diagonal.

Why PARTIAL: the unknown-height recovery, the coverage runs and the outlier runs build both the data and the solution from `sunDirectionEnu`, so an error in the kernel Sun cancels. The known-height recovery with astronomy-engine is the only independent astronomy check (3 or more observations over 3 hours or more, error under 0.01 deg; the engine and kernel Suns differ by up to 0.003 deg). Not a defect, a limit of the evidence. Also the 93 to 97 percent coverage window is wide for 10,000 trials (binomial standard deviation about 0.2 percent); it still killed a 1.5 times variance error (SV6), but a 10 percent error would likely pass. The thresholds of the conditioning warning and the outlier probability are design choices (DECISIONS.md), not derived values, and are tested as stated, not as truths.

## Coverage

`pnpm exec vitest run packages/gnomonics/src/instruments --coverage.enabled --coverage.provider=v8 --coverage.include='packages/gnomonics/src/instruments/**/*.ts' --coverage.exclude='**/*.test.ts' --coverage.reporter=text` with the repository config (run after the new tests, 11 files, 105 tests, 157 s; the report directory was outside the repository). The test-only `oracle.ts` files sit inside these directories and are included in the figures.

| Directory | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| analemmatic | 96.63% | 90.32% | 100% | 100% |
| bifilar | 94.04% | 87.69% | 100% | 98.98% |
| equatorialRing | 95.87% | 91.30% | 97.43% | 99.45% |
| shepherd | 94.65% | 90.41% | 100% | 100% |
| solver | 95.62% | 84.71% | 99.10% | 98.55% |
| all five | 95.37% | 88.07% | 99.08% | 99.10% |

Lowest branch figures: analemmatic `geometry.ts` 73.3% (degenerate guards at lines 59, 96, 137 to 138), bifilar `geometry.ts` 75.0% and `oracle.ts` 63.6%, solver `linalg.ts` 75.0%, `validate.ts` 77.6%, `solve.ts` 84.2%. The earlier run, before the audit tests, gave 95.33 / 87.85 / 98.77 / 99.10: the original tests already executed almost every line, so 99 percent line coverage coexisted with 24 surviving mutants. Line coverage does not measure assertion strength here; the mutation table does.

## What was not done

- No mutants of the validators, the IR styling or the text layout (cosmetic output), and no mutants of the Levenberg-Marquardt internals beyond the model sign: the recovery tests would fail on any convergence break.
- The mutation list is hand chosen (62 mutants), not an exhaustive operator sweep.
- Nothing was checked against a published dial or book (conventions.md section 9 status applies to all five instruments).
