# Gate 2 report: Gnomonic kernel and Drawing IR (plane dials)

Verdict requested: SELF-CERTIFIED, PENDING OWNER REVIEW (written 2026-12-12 from the repository state; the independent audit is a self-audit, per the overnight order).

## Summary

- `packages/gnomonics` renders a valid `DialDocument` to a Drawing IR and simulates the shadow at an instant, as pure functions: `render(doc)`, `renderDetailed(doc)`, `simulate(doc, instant)`.
- Two independent code paths: the general shadow-geometry path (`general.ts`) and closed forms (`closedform.ts`: vector form, trigonometric form, textbook cases, ray-plane intersection, equivalent location), plus a brute-force ray cast in `test/helpers.ts`.
- Line families: hour lines (1 minute steps, longitude shift), declination lines, mean and civil analemmas (full or half-year, daylight saving), noon mark, noon of another place, Babylonian, Italian, unequal and sidereal hours, azimuth, altitude, horizon, furniture, numerals, border.
- `packages/drawing` has exact clipping (rect, circle, ellipse, polygon), adaptive curve sampling with a stated tolerance, the IR invariants checker and a canonical serialiser.
- Not done: a drawn sunlit-domain polygon, horizon masks on hour lines. Mutation testing is deferred by the order.

## Checklist

Commands: `pnpm exec vitest run packages/gnomonics packages/drawing` (187 tests, 14 files in the two packages, all passing on 2026-12-13; the whole workspace `pnpm exec vitest run packages tools`: 609 tests, 46 files); coverage with `GNOMON_SKIP_BENCH_GUARD=1 pnpm exec vitest run packages/gnomonics packages/drawing --coverage --coverage.include='packages/gnomonics/src/**' --coverage.include='packages/drawing/src/**' --coverage.exclude='**/*.test.ts'`.

| Criterion | Result | Evidence |
|---|---|---|
| G2.1 closed forms for horizontal, vertical direct, vertical declining, inclined-declining, polar, equatorial, meridian, <= 1e-9 of dial size | PASS | `src/closedform.test.ts`: 14 dials (both hemispheres, rotations, north and south walls, both faces of the equatorial plane, east and west meridian walls). Rendered hour lines against the vector form, the trigonometric form and the textbook direction; nodus shadow tips (400 sun positions per dial) against the general path, the closed-form ray-plane intersection and the brute-force ray cast; dial centre. Measured worst error on a 600 mm dial: hour lines 4.5e-16 of size, shadow tips 3.9e-11 of size (limit 1e-9). Textbook identities tested separately: tan(theta) = sin(lat) tan(H) horizontal, cos(lat) tan(H) vertical, 15 degree radial spacing equatorial. A one-off manual mutation (shadow sign flipped) made these tests fail; it was not repeated as an automated mutation run. |
| G2.2 general path against closed-form path, <= 1e-6 of dial size, >= 100,000 random dials | PASS | `src/generalVsClosed.gate.test.ts`, seeded. `closedform.ts` was rewritten after the audit: it no longer imports the general path; it has its own plane axes (wall declination and reclination), its own Sun (textbook altitude and azimuth) and the classical per-class shadow formulas. The test compares 100,000 dials with a lit tip (counted, asserted >= 100,000): per dial the Sun is redrawn up to 400 times until a lit tip exists, 100,990 dials drawn, 990 never lit, 2,297 far tips skipped, 0 grazing disagreements. Worst relative error 3.66e-12 (limit 1e-6). Mix: 49,328 southern, 46,734 tilted above 90 degrees, 50,045 rotated. Classical per-class tips (horizontal, vertical direct, vertical declining): 29,071 dials, worst 3.18e-12. 26,459 polar-style hour lines against the vector and trigonometric forms, worst 1.54e-12; 5,873 nodus-read hour lines. |
| G2.3 properties | PASS | `src/properties.test.ts`: hour lines meet at the dial centre, tested by intersecting nodus-trace lines of two declinations (independent of the ray origin; 569 dials, worst 1.2e-13 of size); equinox line straight (200 random dials, 1e-9 of size); any plane equals the horizontal dial of the equivalent location (200 planes, 1e-9); northern and southern dials mirror; continuity: 4,425 polylines resampled at equal parameter (also when the point count changes, 9 changes in the second run), tolerance from a stated Lipschitz bound (L = 6,977 mm per rad, angle bound 1.2e-4 mm; worst ratio to the bound 0.97 for hour lines, 0.57 for declination lines). The old rule that skipped polylines with a changed point count is gone. |
| G2.4 edge-case matrix | PASS | `src/edge.test.ts`: 11 latitudes x 9 plane classes x 5 outlines (495 renders), no violation, and since the audit the matrix asserts content: centre mark present only when the style is not parallel to the plane; hour lines absent where the Sun is never on the lit side (margin < -1e-5), present where lit and not parallel (1,508 present, 1,218 absent asserted); declination lines (solstices, equinox) present only when an independent ray-cast tip falls inside the plate (241 present, 172 absent); named cases (45 N horizontal hours 5 to 19, equator hours 7 to 17, pole, vertical wall at a pole). Sun grazing and `simulate` finiteness as before. |
| G2.5 IR invariants and determinism | PASS | Same file: `checkInvariants` (finite coordinates, inside the outline within 1e-6 mm, provenance, unique ids) on every render above, on the gallery documents (`src/render.test.ts`), and on frames inside and outside the plate; byte-identical canonical serialisation in one process, across a JSON round trip of the document and across a separate Node process (SHA-256 compared); the document is not mutated. |
| G2.6 performance | PASS | `src/perf.gate.test.ts`, 237 entities (vertical declining dial, every family on). Protocol since the audit: 100 warm-up renders discarded, 9 batches of 40 renders with the reference loop between batches, warm = median of all 360 timings, one measurement, no retry and no best-of. Stored baseline `packages/gnomonics/bench/baseline.json`: warm median 3.8 ms, reference loop 1.414 ms, ratio 2.688, cold 45.5 ms (the previous baseline is kept in `packages/gnomonics/bench/archive/`). A ratio more than 20 percent above the baseline (3.225) fails. Five full-suite runs under load: ratio 2.69 to 2.88, cold 61 to 107 ms (target 150), warm 4.3 to 4.6 ms (target 10). New test: 300 random fully featured dials, every per-dial warm median <= 10 ms; measured median 1.58 ms, p95 2.02 ms, worst 2.62 ms. Coverage runs skip the 20 percent guard (`GNOMON_SKIP_BENCH_GUARD=1`); the absolute targets still apply. |
| G2.7 coverage >= 95 % lines, >= 90 % branches | PASS | Measured for `packages/gnomonics/src` and `packages/drawing/src` together (tests excluded), 2026-12-13: lines 98.84 %, statements 97.54 %, branches 96.26 %, functions 95.39 %. Mutation testing: DEFERRED (order section 2.6). |
| Audit follow-up: zodiac and sidereal lines exact | PASS | `src/exactSun.test.ts` (6 tests). Zodiac declinations come from `sunLongitudeCrossing` and `sunApparent` (`tables.ts: zodiacDeclinations`), checked against the ecliptic-to-equatorial relation at the solved ingress (worst 9.8e-15 rad) and against astronomy-engine (worst 3.2 arcsec; limit 1 arcminute). Sidereal lines come from a daily table of apparent declination and right ascension (`siderealRows`), checked against `sunApparent` and, as drawn curves, against a ray cast fed by astronomy-engine (60 curve points, worst 0.0258 mm; limit 0.1 mm). |
| Audit follow-up: every gallery dial draws hour lines and a declination line | PASS | `src/gallery.test.ts` renders every gallery document: hour lines (at least 5, inside the hour range, longer than 1 mm), at least one declination line, invariants, determinism. The meridian dial reads noon only by design (hours disabled): it must have no hour line and a noon mark. `equatorial-rome` now has a 30 mm gnomon (`packages/document/src/gallery.ts`), radial hour lines 15 degrees apart. |
| Audit follow-up: physically thick style (reading edges, noon gap) | PASS | Convention written first in `docs/conventions.md` section 7. `src/thickStyle.test.ts` (6 tests): a brute-force slab shadow oracle (own plane axes, own Sun) shows the drawn line is the outer boundary of the shadow region, on 5 planes (59 lines checked, including hours past 6 h); the noon gap is t wide on the substyle line and t times the sine of the angle between w and the line elsewhere, and the shadow band fills it; thickness 0 or absent is byte-identical to before; only hour lines move; no effect on a perpendicular style. The choice of reading edge is the project's own; it has not been checked against a book (marked in `docs/conventions.md`). |

## Deviations and known issues

- Thick styles: the reading-edge rule is the project's own geometric choice (outer boundary of the shadow band), not taken from a book. The style footprint is still drawn as a rectangle in the furniture layer.
- The sunlit domain is applied by trimming (every family is cut where the Sun is below the horizon or behind the plane). No polygon of the domain is emitted. `horizonMask` trims declination, analemma, azimuth, altitude and horizon curves and the live shadow; hour lines are geometric and ignore it. The document has no field for a mask yet.
- Zodiac signs whose declinations differ by less than 0.002 degree (ingresses symmetric about an equinox or solstice) share one drawn line at their mean; 7 lines are drawn, the label uses the first sign.
- The astronomy kernel changed during this run (low-precision bodies, then the accurate ephemeris). Gate 2 tests do not depend on its accuracy except the simulate test of Paris at the 2026 solstice (azimuth within 2 degrees, altitude 63 to 65 degrees, apparent time within 0.05 h), the analemma-through-API test and `src/chain.test.ts`, which compares `simulate` shadow tips with a ray cast fed by astronomy-engine azimuth and altitude at 280 random instants on 4 planes (worst relative tip error 5.7e-4, tolerance 1 mm absolute within 500 mm).
- `render` does not validate the document. Non-finite input gives non-finite output that `checkInvariants` reports; validation belongs to `@gnomon/document`.
- Text frames outside the plate are dropped, since the IR has to lie inside the outline.

## Changes after the audit (2026-12-13)

Source: `docs/gates/GATE-2-AUDIT.md` (kept unchanged). Details and reasons: `docs/DECISIONS.md`.

- `closedform.ts` rewritten to be independent of the general path; G2.2 now compares 100,000 dials that all have a lit tip.
- Bugs found while doing it, fixed: (1) a style parallel to the plane flipped direction on 1e-17 rounding noise (`context.ts`: deterministic sign rule); (2) nodus-read hour lines of equatorial planes, which sit exactly on the grazing threshold, were missing or ended 3e10 mm away (`general.ts`: ends fixed by the lit condition are moved 1e-6 inside, `render.ts`: trimming to the plate before clipping); (3) the circle and ellipse clipper lost precision for segments whose far end is millions of times the radius away and returned points off the line (`packages/drawing/src/clip.ts`: Lagrange-identity discriminant, new tests).
- Property tests tightened (centre from nodus traces, Lipschitz bound, resampling), edge matrix asserts content, perf guard uses medians with no leniency.
- Zodiac and sidereal lines now use the astronomy kernel.
- One existing test changed: the hemisphere mirror pairing in `test/audit.test.ts` used 1e-6 degree to pair declinations; exact zodiac declinations are antisymmetric only to about 0.0004 degree, so the pairing is 0.002 degree, the 0.05 mm curve bound is unchanged and the required pair count rose from 2 to 7 (10 observed per plane).
- `equatorial-rome` gallery parameters fixed (30 mm gnomon), render test now demands no empty gallery dial.
- Thick-style reading edges and noon gap implemented.

## Decisions taken since the last gate

See `docs/DECISIONS.md`, entries "Phase 2". In short: drawing axes (U, V, n); straight hour lines for every caster; a point of the style line above the surface for reading the style shadow; analemma hour basis rules; zodiac and month lines; trimming rules; 0.02 mm sampling tolerance; additive Provenance fields; two additive bullets in `docs/conventions.md` section 7 (side of the centre the shadow falls on, equivalent location). No existing convention was wrong.

## Decisions needed from the owner

None blocking. Confirm that hour lines of a perpendicular gnomon or free nodus should be drawn only between the solstice curves (the nodus-read rule of the master plan), not extended to the dial centre.

## Risks for the next phase

- The exporters consume `Provenance` and layers; the new optional fields are additive.
- The astronomy kernel will change the numbers in the IR; the structure and the closed-form agreement do not depend on it. The performance baseline needs a re-record then.
- Perpendicular-gnomon dials with a tall gnomon can produce empty dials (the equatorial gallery preset had one before it was fixed); the UI should warn when no hour line is inside the plate.

## Try it yourself (five minutes)

1. `pnpm exec vitest run packages/gnomonics packages/drawing` and check 187 tests pass.
2. Change a sign in `shadowPoint` in `packages/gnomonics/src/general.ts`: the closed-form tests fail.
3. In a Node REPL with tsx: `render(galleryDocument('declining-wall-analemmas-lyon'))` and look at the layers and provenance of the entities; `simulate(doc, Date.UTC(2026, 5, 21, 10, 0))` returns the Sun position, the apparent, mean and civil times and the shadow tip.
4. Print a gallery dial to SVG with the exporters and compare the hour lines with a textbook diagram (horizontal dial: check `tan(theta) = sin(lat) tan(H)` for the 3 pm line, H = 45 degrees).

## Owner actions still outstanding

- Review `docs/conventions.md` section 7 additions.
- Check the thick-style reading-edge convention (`docs/conventions.md` section 7) against a source before a thick-style dial is fabricated.

## Changes after Gate 3 (2026-12-13)

Kernel fixes from the Gate 3 findings. Tests: `presetMatrix.test.ts`, `numerals.test.ts`, `clockLabels.test.ts` in `packages/gnomonics/src`, plus the updated preset and gallery tests of `@gnomon/document`. Status: self-certified, pending owner review.

- **FIX-EQ.** The equatorial preset rendered no hour line, declination line or numeral. Root cause: the preset used a perpendicular gnomon of 0.3 x size. On a plane whose normal is the polar axis the nodus shadow lies at radius `z cot(delta)`, which is at least `z cot 23.44 deg` (about 2.3 z, 208 mm for the 90 mm gnomon), outside the 150 mm plate radius. The preset now uses a polar style perpendicular to the plate (foot at the centre, height 0.15 x size). Hour lines are rays from the foot, 15 degrees per hour, the summer solstice circle (radius about 0.345 x size) is inside the plate. All presets at latitudes -66 to 66 (matrix -60, -33.9, 0, 10, 30, 45.76, 60 and both ends) give hour lines (the meridian preset by design gives the noon analemma instead), a declination line, numerals and clean invariants. Oracles: a ray cast of the Sun through the style written in the test, the 15 degree identity, circle radius `z cot(delta)`.
- **FIX-NUM.** Numerals use an estimated text width (0.6 x height per character), stay inside the outline inset by the border, do not overlap, shrink together down to 60 percent of the requested height, and are dropped with a message in `RenderInfo.warnings` when they still do not fit. New optional `layout.numerals.fold12` (default false) labels 13 to 24 as 1 to 12. `RenderInfo` gains `warnings`, `NumeralAnchor` gains `labelHours`, `heightMm`, `widthMm` (additive). Numeral entities may now have a height below the document value. Rule in `docs/conventions.md` section 7.
- **FIX-DST.** With civil time and daylight saving the numerals and subdivision labels of the straight hour lines carry the civil clock hour (rule in `docs/conventions.md` section 7). The positions of the lines do not change. Oracle: bisection on the topocentric hour angle on three summer dates plus the time zone provider and Intl.
- Gate 3 artifacts: the stored exports under `docs/gates/gate3-artifacts/` were made with the old numeral placement; `tools/validation/src/gate3-scale.test.ts` compares them with a fresh render and fails until the journeys are run again.
