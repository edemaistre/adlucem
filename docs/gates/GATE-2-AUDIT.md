# Gate 2 audit (self-audit from the repository state, 2026-12-12)

Scope: `packages/gnomonics` and `packages/drawing`, read against `docs/MASTER_PLAN.md` Gate 2 and `docs/gates/GATE-2.md`. The implementation was not changed. One test file was added: `packages/gnomonics/test/audit.test.ts` (11 tests, own seed, own plane frame, own Sun construction).

## Runs

- `pnpm exec vitest run packages/gnomonics packages/drawing`: 11 files, 141 tests, all pass (130 builder tests plus the 11 audit tests).
- Coverage (command of GATE-2.md): lines 98.67 %, branches 96.83 %, statements 97.68 %, functions 94.61 %. Matches the report.
- `tsc --noEmit` for both packages passes. `eslint packages/gnomonics packages/drawing` passes.
- Repository-wide `pnpm lint` fails (2,723 errors), all in `apps/web` (built bundle `apps/web/dist-offline-e2e/**`, `public/sw.js`, e2e and a few `src` files). It is outside Gate 2 but breaks the "pnpm lint passes" rule for everyone.
- No skipped, quarantined or `test.fails` tests in the two packages. No thresholds appear loosened.

## Independent re-derivation (physical ray cast, `audit.test.ts`)

Plane described physically (outward normal, viewer faces the plane, right = facing x up), Sun built from the equatorial triad `cos d cos H m + cos d sin H w + sin d a` with `m` the meridian equator point, `w` west, `a` the pole. No kernel helper used except `render()`.

1. Horizontal dial, latitude 48.85, style foot (3,-2), stand-off 15, nodus 40 along the style. The 15 h line (H = 45 deg) renders with direction angle 36.97936101 deg from North towards East; by hand `atan(sin 48.85 deg * tan 45 deg)` = 36.97936101 deg. Shadow of two points of the style line for six hours (6, 8, 10, 12, 13, 15, 17 h): every rendered point lies within 1.3e-13 mm of the physical line, and physical shadows of style points at positive height lie on the rendered polyline (side check).
2. Vertical declining wall, latitude 45, A_n = 215 deg (D = 35 W), foot (10,-5), stand-off 25, nodus 30: dial centre by hand (-7.505188, 25.519365) mm, rendered centre the same to 1e-12. Noon line vertical at x = -7.5052. Six hour lines within 4.6e-14 mm of the ray cast, and the side check passes.
3. Inclined plane, latitude -35, A_n = 20, tilt 70: six hour lines within 9.2e-14 mm.
4. Declination lines (nodus shadow): vertical declining wall, summer solstice (d = 23.43787 deg), H = 40 deg: by hand (51.738, -90.253) mm, on the rendered polyline to 0.019 mm (kernel sampling tolerance is 0.02 mm). 53 to 63 points per case on three planes (horizontal 48.85, vertical declining, inclined south), worst distance to the rendered curve 0.0181, 0.0188, 0.0154 mm.
5. 100,000 random dials of my own (lat uniform in +-90, tilt 0 to 180, azimuth 0 to 360, rotation in 30 % of dials, nodus caster, size 100 to 1000 mm): 99,219 lit tips compared with the physical ray cast, worst relative error 2.8e-11; 60,486 dials had at least one lit tip, 30,391 southern, 20,331 with tilt above 90 deg, 57,813 tilted between 5 and 175 deg, 18,133 rotated.
6. Mirror tests: east-west (azimuth 360 - A_n, hour 24 - h, x mirrored) on four planes (hour lines, 1e-6 mm) and hemisphere (latitude -lat, A_n -> 180 - A_n, declination sign swapped) on 200 random dials with the physical oracle and on three rendered planes (declination curves within 0.05 mm). All pass.

## Findings

1. G2.2 count is generous. The tip test draws 100,000 dials with four Sun positions each, but only about 60 percent of dials produce a lit tip (the same share in my own run), so about 60,000 distinct dials are compared; 99,546 comparisons were made. Hour lines compare 26,459 polar-style dials and 5,873 nodus-read dials. The wording "at least 100,000 random dials" is met by draws, not by compared dials. Raising the number of Sun draws per dial (or redrawing until a lit tip) would fix it.
2. The closed-form tip path (`closedFormShadow`) copies the plane-axis construction (`axes()` in `closedform.ts` is `planeFrame()` again) and the same Sun formula as the astro kernel, and shares the nodus position from the context. The general-versus-closed tip agreement therefore tests rewriting, not independent physics. The hour-line comparison (general ray from the style versus vector and trigonometric forms) is a genuinely different path, and my physical oracle confirms absolute correctness.
3. G2.3 "hour lines meet at the dial centre" is true by construction for a polar style: the general path emits `{origin: centre, dir}` and the test measures the clipped segment against that centre. The test can only fail through clipping. The independent evidence for the centre is `closedform.test.ts` (dial centre against `closedFormCentre`) and the ray-cast checks above.
4. G2.3 continuity uses 1e-6 deg or mm perturbations and a tolerance of 1e-4 of dial size (0.05 mm at 500 mm). That is a weak bound (it tolerates a derivative of 50,000 mm per degree). Declination polylines with a different point count after perturbation are skipped.
5. G2.4 asserts invariants and no exceptions only (finite, inside outline, provenance). It does not assert content (for example which families are present at the polar circles), except for the few named sub-tests.
6. G2.6: the 20 percent regression guard takes the best of up to four attempts, the cold time is measured inside a process that has already imported the kernel, and the report states that 600 random fully featured dials had a worst case of 11.7 ms (script not in the repository). The criterion text covers "a fully featured plane dial", so it holds for the benchmark dial (3.8 ms warm, 36 ms cold) but not for every dial.
7. Mutation testing is deferred by the order. The manual sign-flip check in the report was not automated. My ray cast tests would fail on a sign flip in either the hour-line side or the tip.
8. Repository-wide `pnpm lint` is red because of `apps/web` (see Runs). Not a Gate 2 defect, but the order requires it green.
9. The declination polylines sit at 0.015 to 0.019 mm from the exact curve, close to the stated 0.02 mm tolerance. Fine for a 1e-4 mm export match only if the exporter reads the sampled points, not the analytic curve.

## Verdicts

| Criterion | Audit verdict |
|---|---|
| G2.1 | PASS |
| G2.2 | PARTIAL (passes, count overstated, tip path low independence) |
| G2.3 | PASS (centre test weak by construction, continuity tolerance loose) |
| G2.4 | PASS (invariants only) |
| G2.5 | PASS |
| G2.6 | PASS (best-of-4 guard, benchmark dial only) |
| G2.7 | PASS for coverage, DEFERRED for mutation |
