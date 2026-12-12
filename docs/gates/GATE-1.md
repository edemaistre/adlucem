# Gate 1 report: Astronomy and time kernel (`@gnomon/astro`)

Verdict requested: APPROVE WITH CONDITIONS. SELF-CERTIFIED, PENDING OWNER REVIEW (written 2026-12-12 from the repository state; the independent audit is a self-audit, per the overnight order). One criterion (G1.3) is PARTIAL and one item (mutation score) is DEFERRED.

## Summary

- `packages/astro` computes the apparent geocentric Sun (VSOP87D Earth truncated to 134, 7 and 21 terms, light time by retarded time, FK5 offset, IAU 2000B nutation, IAU 2006 obliquity), sidereal time, the equation of time, the topocentric direction with exact parallax on the WGS84 ellipsoid and optional refraction, rise, transit and set, twilights, equinoxes, solstices and zodiac ingresses.
- Time scales: Instant read as UT1, TT = UT1 + delta T. Delta T from the IANA leap-second table (1972 to 2027-06-28) and the Espenak and Meeus polynomials elsewhere, with a stated uncertainty envelope.
- The frozen API signatures keep working with accurate bodies, `sunLowPrecision` stays as a coarse oracle, and the Intl time-zone provider was rewritten.
- The oracle is JPL Horizons (DE441), 20,000 plus 4,000 geocentric instants, 3,600 EoT instants, 4,600 topocentric samples at 46 sites and 72 rise or set crossings, all stored in `tools/validation/fixtures` with provenance. A second independent copy of tzdata (Python `zoneinfo`) checks the time-zone provider on 22,360 instants.
- Data modules are generated from stored raw files with the sha256 recorded (`tools/validation/scripts/generate-data.ts`); the error budget is `docs/error-budget.md`.

## Checklist

Commands: `pnpm exec vitest run packages/astro tools/validation` (124 tests in 12 files, all passing at the time of writing, about 16 s in total); `pnpm exec tsx tools/validation/scripts/gate1-report.ts` prints the numbers below from the fixtures; coverage with `pnpm exec vitest run --coverage --coverage.include='packages/astro/src/**'`.

| Criterion | Result | Evidence |
|---|---|---|
| G1.1 apparent geocentric RA and Dec of the Sun in TT, <= 5" over 1800 to 2200 (20,000 random instants; stretch <= 1"), <= 1' over -1000 to +3000 | PASS, stretch met | `tools/validation/src/gate1-horizons.gate.test.ts`, fixtures `sun-geocentric-1800-2200.json` (20,000 instants, seed 20261212) and `sun-geocentric-wide.json` (4,000 instants, seed 31415926), Horizons "a-app" at TT Julian dates, so no delta T enters. 1800 to 2200: max RA error 0.527", max Dec error 0.302", max separation 0.520", RMS 0.167". -1000 to +3000: max RA 2.383", max Dec 1.520", max separation 2.315" (limit 60"). |
| G1.2 equation of time <= 0.5 s over 1800 to 2200 | PASS | Same file, fixture `sun-eot.json` (3,052 instants from 1800 to 2200). Reference derived from Horizons RA and local apparent sidereal time with Horizons UT1 minus UTC and delta T (derivation in the fixture header). Max error 0.032 s with identical time-scale inputs; 0.035 s end to end with the kernel delta T model, for instants before 2026.9 (Horizons freezes delta T after its last leap second, so later instants are compared only with identical inputs). |
| G1.3 topocentric direction <= 0.005 degree of the reference with identical time-scale inputs; rise and set <= 10 s for latitude within 60 degrees under the same refraction convention | PARTIAL | Topocentric, `gate1-horizons.gate.test.ts`, fixture `sun-topocentric.json` (46 sites, 100 instants each). Latitude below 88 degrees: n = 4,000, max 0.00153 degree (limit 0.005). Latitude 88 to 89.5: max 0.00631 degree, which exceeds the limit. Latitude 89.5 to 90: max 0.07485 degree (89.9 degrees at lon 15). The excess near the poles is bounded at 0.1 degree by a separate test that also fails if it ever drops under 0.005 (so the exclusion is checked, not assumed). The likely cause is polar motion, which the kernel does not model; this attribution rests on the 1/cos(latitude) growth and the size, not on a measured decomposition (`docs/error-budget.md` section 4). Rise and set, fixture `sun-events.json` (36 sites from -60 to +60 degrees, thresholds 0 and -50 arcminutes, 144 crossings): max error 0.062 s (limit 10 s). Refraction convention: airless on both sides (Horizons airless apparent elevation against the kernel's geometric altitude); refraction is not compared with Horizons. Also: Horizons apparent ecliptic longitude at the 44 kernel season instants (1990 to 2040) is within 0.2585" of 0, 90, 180, 270 degrees, which is 6.3 s of time. |
| G1.4 edge cases documented and tested, no NaN, no exception | PASS | `packages/astro/src/edge-cases.test.ts` (31 tests): both poles (finite results, altitude equals the declination), polar day and night (Tromso, the pole, twilights at the polar circle), equator (day length, zenith transit), date line (longitude +180 and -180 are the same place, events ordered near the line, Kiritimati UTC+14 and Pago Pago UTC-11), leap seconds (2016-12-31 and 2012-06-30 continuity, delta T steps by one second), DST transitions (Europe/Paris 2026 transition instants, Lord Howe 30 minute saving, southern hemisphere zones, events defined by the Instant), year boundaries (1 January and 31 December of every seventh year from 1900 to 2100, the leap-cycle mean across a century non-leap year, season spacing), far past and future (years -4712 to +12000 and the representable extremes of +-8.64e15 ms give finite values; non-finite input is rejected with `RangeError` in the zone provider). The properties file adds 100,000-case finiteness checks over -1000 to +3000. Behaviour is described in `packages/astro/README.md`. Time-zone provider against zoneinfo: `tools/validation/src/timezone.gate.test.ts`. |
| G1.5 coverage >= 95 % lines and >= 90 % branches; property tests >= 100,000 cases; mutation score | PASS for coverage and properties, mutation DEFERRED | Coverage run over `packages/astro/src/**` (tests excluded from the figure by the include pattern, data modules included): lines 100 %, branches 98.46 %, statements 99.77 %, functions 100 %. `packages/astro/src/properties.gate.test.ts`: 15 properties, each 100,000 cases with seed 20261212, about 10 s in total. Mutation testing: DEFERRED by the order. |
| G1.6 `docs/error-budget.md` quantifies every error source in arcseconds and seconds of dial time | PASS | `docs/error-budget.md` (10 sources, summary table plus one section per source). `tools/validation/src/provenance.test.ts` checks that every row carries a number in both columns. The figures come from the measurements above and from the kernel itself (analytic sensitivities, refraction values). |

## Try it yourself

```
pnpm exec tsx tools/validation/scripts/gate1-report.ts
pnpm exec vitest run packages/astro tools/validation
pnpm exec vitest run --coverage --coverage.include='packages/astro/src/**'
```

To rebuild a fixture from Horizons (network needed, throttled to two requests per second): `pnpm exec tsx tools/validation/scripts/fetch-horizons.ts geocentric` (names: `geocentric wide eot topocentric events`). The Python fixture: `python3 -I tools/validation/scripts/tz_fixture.py`.

## Deviations and known issues

- G1.3 near the poles: see the table. For latitude below 88 degrees the criterion holds with a factor 3 of margin. Between 88 and 90 degrees it does not hold.
- UT1 is taken as UTC inside 1972 to 2027 (error up to 0.9 s, 13.5" of hour angle). The kernel carries no Earth-orientation data.
- Delta T after 2027-06-28 is an extrapolation with an engineering uncertainty estimate (4.9 s in 2050, 17 s in 2100, 61 s in 2200). Before 2027 the stated uncertainty is tested to cover the Horizons delta T at 2,191 samples. Before year 1400 the envelope has a floor of 300 s because the two models differ by up to 248 s.
- The first uncertainty envelope failed that test (between years 1000 and 1600) and was replaced; the test was not changed.
- The equation of time outside the validated range, and the whole kernel outside -1000 to +3000, is finite but carries no accuracy statement. The ephemeris epoch is clamped to years -8000 to +12000.
- `createIntlTimeZoneProvider`: UTC offsets match zoneinfo exactly except for two zones with differing tzdata content (Africa/Casablanca, 34 rows; Asia/Tehran, 3 rows in 1979). The standard offset is exact for every zone with regular daylight saving and wrong at some instants in 19 irregular zones (permanent changes of standard time, negative daylight saving, double summer time), up to 27 percent of samples in one zone. The bound in the test is 30 percent. Instants before 1800 use the 1800-01-01 offset.
- Refraction is a model with no comparison against Horizons or measurements.
- The NREL SPA worked example was not used because the NREL server was not reachable from the run environment. The secondary oracle in the unit tests is `astronomy-engine` 2.1.19 at about 1 arcminute for the Sun and 0.15" for nutation.
- Horizons details that affected the reference and are recorded in the fixture headers: POST requests, batches of 75 times (50 for topocentric), the 53 mas offset of its equinox from the IAU 2006 frame (inside the margin above), `TDB-UT` being TDB minus UTC (true delta T needs UT1 minus UTC), and `UT1-UTC` missing before 1962 (taken as 0).
- Sun series truncation: the finer cutoff 6e-8 gave 0.26" max over 1800 to 2200 instead of 0.52" at about twice the cost; the coarser value is the shipped one (`TRUNCATION` in `generate-data.ts`).
- The mutation score is DEFERRED by the order.
- Outside this package: `pnpm lint` reports 3 errors in `apps/web` files that belong to another owner, and 3 tests in `apps/web/src/modules/view3d/scene.test.ts` fail in the shared tree at the time of writing. None is in `packages/astro` or `tools/validation`, which lint and test clean.

## Decisions taken since the last gate

See `docs/DECISIONS.md`, entries "Astro". In short: VSOP87D truncation cutoffs; the Instant read as UT1 with delta T from the leap table; `sunDirectionEnu` stays geocentric and `sunTopocentric` is new; epoch clamp; the polar exclusion for G1.3; Horizons request handling and UT1 reference derivation; the delta T envelope; the standard-offset rule in the Intl provider. `noonUtcInstant` clamps the day to the month length, so 29 February in a common year becomes 28 February in the leap-cycle mean.

## Decisions needed from the owner

See the "Gate 1" block of `docs/MORNING_REVIEW.md`: polar-cap accuracy (IERS polar motion or an accepted exclusion), whether to carry an IERS UT1 minus UTC table, how to treat future delta T, the SPA worked example, a better standard-offset rule, and the VSOP87 redistribution terms (`docs/licences-data.md`).

## Risks for the next phase

- Dials near the poles (above 88 degrees) inherit the polar-motion gap. Gnomonic accuracy there is limited by the kernel, not by the geometry.
- Civil-time correction for the 19 irregular zones can be one hour off in some years; the dial layer should not trust `standardOffsetMinutes` for them.
- Performance: `sunApparent` takes about 3 us, `sunTopocentric` about 5 us and `sunRiseTransitSet` about 1.4 ms per day on this machine (measured once, not a benchmark). The Gate 2 performance baseline was recorded with the low-precision Sun. The gnomonics tests pass with the accurate kernel (116 tests); the performance guard in `packages/gnomonics/src/perf.gate.test.ts` fails only when coverage instrumentation is on (ratio 2.28 against a limit of 1.69 in one run), which that test documents and handles with `GNOMON_SKIP_BENCH_GUARD=1`. Re-record the baseline (`RECORD_BENCH=1`) if the accurate Sun is used in the dial hot path.
