# @adlucem/gnomonics

Plane-dial kernel. Pure TypeScript, no clock, no randomness, no host API. Angles are radians inside, degrees and millimetres at the Dial Document boundary (`@adlucem/document`). Every convention is in `docs/conventions.md`; read sections 3 to 7 first.

## API

```ts
import { render, renderDetailed, simulate } from '@adlucem/gnomonics';

render(doc: DialDocument, opts?: RenderOptions): DrawingIR          // all line families, clipped, with provenance
renderDetailed(doc, opts?): { ir, info }                              // plus dial centre, style height, substyle, numeral anchors
simulate(doc, instantMs, opts?): ShadowState                          // the shadow at one instant (time is an argument)
```

- `RenderOptions`: `timeZone` (a `TimeZoneProvider`, default Intl, read only for civil time and longitude correction), `toleranceMm` (curve sampling tolerance, default 0.02 mm), `horizonMask` (obstruction altitude by Sun azimuth).
- `ShadowState`: `sunlit`, `sunAzimuthDeg`, `sunAltitudeDeg`, `hourAngleDeg`, `declinationDeg`, `equationOfTimeMinutes`, `apparentTimeHours`, `meanTimeHours`, `civilTimeHours`, `shadowTipMm | null`, `styleShadowMm | null`.
- Frames: `planeFrame(plane)`, `toPlane`, `fromPlane`, `isSunlit`. The kernel works on the drawing axes `(U, V, n)`: the plane axes `(u, v)` turned by the in-plane rotation, so the rotation never enters the physics. Caster positions and the outline are in drawing coordinates.
- General path: `sunPlane`, `shadowPoint`, `nodusShadow`, `litHourAngles`, `litTanDeclination`, `generalHourLine`, `declinationSampler`.
- Closed forms: `classifyPlane`, `hourRayVector`, `hourRayTrig`, `classicalHourDirection`, `closedFormCentre`, `closedFormShadow`, `equivalentLocation`.
- `horizontalDialSkeleton` is deprecated and kept only because `apps/web` still imports it.

## Two independent paths

`general.ts` computes shadows from sun directions: the shadow of a point at height z for a Sun direction s' on the plane axes is `P = (x - z s'x / s'z, y - z s'y / s'z)`, defined only when `s'z > 1e-9`. An hour line is the shadow of the style (polar style) or the locus of nodus shadows over the lit declinations (other casters). A declination line is the locus over the lit hour angles. The lit hour angles for a fixed declination are found analytically (two arcs on the circle).

`closedform.ts` does not call `general.ts`. It has the vector form `d = n x (a x s0)`, the trigonometric form with the style height and the substyle hour angle, textbook formulas for the horizontal and vertical (direct and declining) dials, a direct ray-plane intersection, and the equivalent-location transform. `test/helpers.ts` adds a third check, a brute-force ray cast written from the altitude and azimuth of the Sun.

Why hour lines are straight for any nodus: at a fixed hour angle the Sun directions of all declinations lie in one plane through the axis direction, so the shadows of one point are collinear. In `t = tan(dec)` the shadow is a ratio of two linear functions of `t`.

## Line families

| Family | Read at | Notes |
|---|---|---|
| Hour lines of apparent time, with or without longitude shift (1 minute steps and up) | style edge on polar styles, nodus otherwise | ray from the dial centre, full line when the style is parallel to the plane. With `lines.hours.hideOutsideSolstices` each line is cut to the segment between the nodus shadows at the two solstice declinations (`clipHourToSolsticeBand`, conventions.md section 7) |
| Declination: solstices, equinoxes (declination 0), zodiac, 21st of each month, any date | nodus | adaptive sampling, exact clipping |
| Analemmas of mean or civil time, full or half-year branches, daylight saving through a `TimeZoneProvider` | nodus | 4 day table with the solstices and the switch days |
| Noon mark (analemma of local mean noon), noon of another place (apparent) | nodus / style edge | |
| Babylonian, Italian, unequal, sidereal hours | nodus | sidereal uses the half-year branch to recover the right ascension |
| Azimuth lines, altitude curves, horizon line | nodus | trimmed to the band between the solstice declinations |
| Furniture: dial centre, substyle line, nodus foot, style footprint (with thickness), numeral anchors, border, outline | | |

Not implemented: reading edges and noon gap of a style with physical thickness (the footprint is drawn, the shadow edges are not), a drawn polygon of the sunlit domain (trimming is done by the lit tests, and `horizonMask` is the hook for obstructions; hour lines ignore the mask).

## Tests

`pnpm exec vitest run packages/gnomonics packages/drawing`. The 100,000 dial comparison is `src/generalVsClosed.gate.test.ts`, the timing test is `src/perf.gate.test.ts` (baseline in `bench/baseline.json`, re-record with `RECORD_BENCH=1` only when a kernel change legitimately moves it; coverage runs set `ADLUCEM_SKIP_BENCH_GUARD=1`).
