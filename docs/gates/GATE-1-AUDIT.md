# Gate 1 self-audit (astronomy and time kernel)

Written 2026-12-12 (about 23:45 CET) from the repository state, without the builder's reasoning. Self-audit under section 2.6 of the overnight order. No implementation file was changed. No existing test was changed. Temporary scripts used for the audit ran from the scratchpad and are not in the repository.

## What was run

- `pnpm exec vitest run packages/astro tools/validation`: 12 files, 125 tests, all pass (the gate report says 124; one test was added since).
- `pnpm exec vitest run --coverage --coverage.include='packages/astro/src/**' packages/astro tools/validation`: statements 99.77 %, branches 98.46 %, functions 100 %, lines 100 %. Matches the report. No coverage threshold is enforced by the vitest config: the check is manual.
- `pnpm exec eslint packages/astro tools/validation`: exit 0. `pnpm lint` over the whole repo reports 74 errors, all in other packages (the gate report says 3 at the time it was written).
- `tsc --noEmit` for `packages/astro` and `tools/validation`: clean.
- No `.skip`, `.todo`, `.fails`, `.only` or quarantined tests in `packages/astro` or `tools/validation`. No threshold in the gate tests is looser than the MASTER_PLAN number, except the documented exclusion of latitudes above 88 degrees in G1.3.

## Independent numerical re-derivation

All reference values fetched by the auditor from JPL Horizons (api, DE441, geocentric, apparent RA and Dec "a-app", TT Julian Dates, EXTRA_PREC) at 23:40 to 23:50 CET. Kernel: `sunApparentTt(jdTt)`.

| JD (TT) | Calendar | Horizons RA, Dec (deg) | Kernel error RA, Dec (arcsec) |
|---|---|---|---|
| 2378496.5 | 1800-01-01 | 281.345948748, -23.056988264 | -0.119, -0.210 |
| 2415020.5 | 1900-01-01 | 281.045942957, -23.062916418 | 0.082, 0.016 |
| 2460476.0 | 2024-06-14 12:00 | 83.377896939, 23.298816265 | 0.071, 0.060 |
| 2816787.5 | 3000-01-01 | 281.053324681, -22.920281601 | 0.338, 0.149 |
| 1355818.5 | 1001 BC (year -1000) | 283.471632926, -23.226533223 | 1.491, -0.903 |

All are inside the 5 arcsec (1800 to 2200) and 60 arcsec (-1000 to +3000) limits, and consistent with the reported maxima (0.527" and 2.383").

Fixture spot checks (rows copied from the stored fixtures, re-queried live): four geocentric rows (1970, 2037, 2147, year 879) match the stored RA and Dec to all 9 stored digits; one topocentric row (Tokyo 35.7 N 139.7 E, JD 2418198.4230) matches the stored azimuth 100.802718565 and elevation 20.748587419 exactly. The fixtures are real Horizons output. `fetch-horizons.ts` imports the kernel only to choose sample windows around events (header says so, and the stored values match live Horizons).

Equation of time from first principles. Definition (docs/conventions.md section 3): apparent minus mean solar time. Evaluated with Meeus eq. 28.1, E = L0 - 0.0057183 deg - alpha_apparent + dpsi cos(eps), with L0 from the Meeus polynomial, a four-term nutation in longitude, and alpha_apparent from Horizons. Kernel: `equationOfTimeFromJd(jdUt1, jdTt)` with delta T of -2.7 s (1900) and 69.2 s (2024).

| JD (TT) | Calendar | First principles (s) | Kernel (s) | Difference (s) |
|---|---|---|---|---|
| 2415020.5 | 1900-01-01 | -205.79 | -205.85 | -0.064 |
| 2460476.0 | 2024-06-14 12:00 | -24.37 | -24.57 | -0.203 |
| 2460617.0 | 2024-11-02 12:00 | 987.44 | 987.22 | -0.219 |

The 0.2 s differences are of the size of the auditor's own truncated nutation (3 arcsec = 0.2 s), not a kernel defect. The kernel is inside 0.5 s of an independent derivation, and 987 s on 2 November is the known early-November maximum. The builder's much tighter 0.03 s figure comes from the stored Horizons-derived EoT fixture and was not re-derived at that precision here.

Polar motion attribution (G1.3). For the six fixture sites above 80 degrees, the maximum topocentric error multiplied by cos(latitude) is 0.31 to 0.52 arcsec at every site (89.9 N: 269.4" gives 0.47; 89.5 N: 59.1" gives 0.52; 85 N: 5.5" gives 0.48; 88 S: 8.8" gives 0.31). A constant product means the error behaves like a fixed site-position offset of about 0.3 to 0.5 arcsec, which is the size of polar motion. This supports the builder's attribution, which is still not a measured decomposition.

## Criteria

| Id | Auditor verdict | Evidence and reservations |
|---|---|---|
| G1.1 | PASS | Gate test passes now (20,000 instants, max separation 0.520", stretch met; 4,000 wide, 2.315"). Fixtures are real Horizons output (spot checked). Five independent instants above agree. Comparison is in TT, no delta T involved. |
| G1.2 | PASS | 3,052 instants, 0.032 s identical inputs, 0.035 s end to end before 2026.9. Independent first-principles check within 0.22 s (limited by the auditor's nutation). Caveat: the reference is built from Horizons RA and Horizons LAST, so the "identical inputs" comparison checks RA and sidereal time but shares the EoT definition with the kernel; the first-principles check above covers that. After 2026.9 only the identical-input comparison exists. |
| G1.3 | PARTIAL | Topocentric: PASS for latitude below 88 degrees (n = 4,000, 0.00153 deg). FAIL at 88 to 90 degrees (0.0749 deg at 89.9). The exclusion is declared, bounded and tested. Rise and set: PASS (n = 144 crossings, 0.062 s), but only the airless convention is tested, so the kernel refraction model has no Horizons or measured reference at all (it is optional and off by default). Seasons: 0.2585" over 44 instants. |
| G1.4 | PASS | 31 edge-case tests pass; coverage of poles, polar day and night, equator, date line, leap seconds, DST, year boundaries and far epochs is real. Reservations: many assertions are "finite and in range" only; far-past or far-future values outside -1000 to +3000 are finite because the ephemeris epoch is clamped, not because they are accurate; the test titled "31 December 23:59:59" uses noon UTC. DST is tested only on the time-zone provider (Europe/Paris, Lord Howe, Sydney), not on any Sun quantity. |
| G1.5 | PARTIAL | Coverage 100 % lines, 98.46 % branches (measured now). 15 property tests at 100,000 cases with a fixed seed pass. Several properties are invariant or self-consistency checks, not oracle checks (RA and Dec against ecliptic coordinates, hour angle linear in longitude, unit-norm vectors), so they guard against regressions more than against wrong physics. Mutation score is DEFERRED by the order. No coverage threshold is enforced in CI. |
| G1.6 | PASS | `docs/error-budget.md` lists 10 sources with arcsec and seconds. `provenance.test.ts` checks only that each row contains a digit in both columns, which is weak; the numbers themselves agree with the measurements above (polar motion row consistent with the cos(latitude) scaling found by the auditor). |

## Defects and findings, most serious first

1. G1.3 is not met above 88 degrees of latitude: 0.0749 deg at latitude 89.9 against a 0.005 deg limit. The cause is probably polar motion (supported, not proven). File: `tools/validation/src/gate1-horizons.gate.test.ts` lines 33 to 45. The criterion should stay PARTIAL until IERS polar motion is added or the owner accepts the exclusion.
2. The kernel's refraction model is never compared with anything external (no Horizons REFRACTED comparison, no measured data). Rise and set pass on an airless convention only. File: `tools/validation/src/gate1-horizons.gate.test.ts` line 46 and `packages/astro/src/sun.test.ts` (refraction tests are shape checks).
3. The delta T uncertainty envelope was replaced after the first version failed the coverage test against the Horizons delta T. The final test therefore checks an in-sample calibration, not an independent validation of the envelope (the report discloses the replacement). File: `tools/validation/src/deltat.gate.test.ts` line 24.
4. Time-zone gate tolerances were set after observing the results: an allowlist of 19 irregular zones, a 60-row allowance for two zones and a 30 percent bound. The UTC offset comparison against Python zoneinfo is real and exact for all other zones; the standard-offset result is weaker than the table suggests. File: `tools/validation/src/timezone.gate.test.ts` lines 15 to 55.
5. `packages/astro/src/api.ts` lines 129 to 135 use `Intl.DateTimeFormat` inside a kernel package. ESLint does not flag it. It is a language API, not DOM or Node, but it makes the provider depend on the host ICU data. The gate report discloses the provider behaviour.
6. Coverage and property thresholds are not enforced by any configuration, only measured by hand. File: `vitest.config.ts`.
7. Cosmetic: `void jdTtToInstant; void sunLongitudeCrossing;` in `tools/validation/src/gate1-stats.ts` lines 196 and 197 are dead statements; the gate report test count (124) is out of date (125); `provenance.test.ts` accepts any digit as a quantified error source.
8. Repo-wide `pnpm lint` fails with 74 errors outside the two audited packages (the report said 3). Not a Gate 1 defect, but the shared tree is not lint-green.

## Limits of this audit

Five geocentric instants, three EoT values, five fixture rows and the polar scaling were re-derived. The 20,000-instant fixture was not re-fetched. The rise and set fixture and the tz fixture were not re-derived. The audit was by the same model family as the builder and shares that blind spot.
