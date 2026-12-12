# Gate 2 report: Gnomonic kernel and Drawing IR (plane dials)

Verdict requested: SELF-CERTIFIED, PENDING OWNER REVIEW (written 2026-12-12 from the repository state; the independent audit is a self-audit, per the overnight order).

## Summary

- `packages/gnomonics` renders any `DialDocument` to a Drawing IR and simulates the shadow at an instant, as pure functions: `render(doc)`, `renderDetailed(doc)`, `simulate(doc, instant)`.
- Two independent code paths: the general shadow-geometry path (`general.ts`) and closed forms (`closedform.ts`: vector form, trigonometric form, textbook cases, ray-plane intersection, equivalent location), plus a brute-force ray cast in `test/helpers.ts`.
- Line families: hour lines (1 minute steps, longitude shift), declination lines, mean and civil analemmas (full or half-year, daylight saving), noon mark, noon of another place, Babylonian, Italian, unequal and sidereal hours, azimuth, altitude, horizon, furniture, numerals, border.
- `packages/drawing` has exact clipping (rect, circle, ellipse, polygon), adaptive curve sampling with a stated tolerance, the IR invariants checker and a canonical serialiser.
- Not done: reading edges and noon gap of a physically thick style, a drawn sunlit-domain polygon, horizon masks on hour lines. Mutation testing is deferred by the order.

## Checklist

Commands: `pnpm exec vitest run packages/gnomonics packages/drawing` (130 tests, 10 files in the two packages, all passing at the time of writing); coverage with `GNOMON_SKIP_BENCH_GUARD=1 pnpm exec vitest run packages/gnomonics packages/drawing --coverage --coverage.include='packages/gnomonics/src/**' --coverage.include='packages/drawing/src/**' --coverage.exclude='**/*.test.ts'`.

| Criterion | Result | Evidence |
|---|---|---|
| G2.1 closed forms for horizontal, vertical direct, vertical declining, inclined-declining, polar, equatorial, meridian, <= 1e-9 of dial size | PASS | `src/closedform.test.ts`: 14 dials (both hemispheres, rotations, north and south walls, both faces of the equatorial plane, east and west meridian walls). Rendered hour lines against the vector form, the trigonometric form and the textbook direction; nodus shadow tips (400 sun positions per dial) against the general path, the closed-form ray-plane intersection and the brute-force ray cast; dial centre. Measured worst error on a 600 mm dial: hour lines 4.5e-16 of size, shadow tips 3.9e-11 of size (limit 1e-9). Textbook identities tested separately: tan(theta) = sin(lat) tan(H) horizontal, cos(lat) tan(H) vertical, 15 degree radial spacing equatorial. A one-off manual mutation (shadow sign flipped) made these tests fail; it was not repeated as an automated mutation run. |
| G2.2 general path against closed-form path, <= 1e-6 of dial size, >= 100,000 random dials | PASS | `src/generalVsClosed.gate.test.ts`, seeded. 100,000 random dials, 4 sun positions each: 99,546 lit tip comparisons, worst relative error 3.0e-13. 26,459 polar-style hour lines against the vector and trigonometric forms, worst 1.5e-12 (includes polar, equatorial and meridian planes at 15 percent of the draws, latitudes 0, tropics, polar circles and the poles at 10 percent). 5,873 nodus-read hour lines. Runs in under 1 s. |
| G2.3 properties | PASS | `src/properties.test.ts`: hour lines meet at the dial centre (300 random dials, over 1,000 lines); equinox line straight (200 random dials, collinear to 1e-9 of size); any plane equals the horizontal dial of the equivalent location (200 planes, shadow tips equal up to one fixed rotation, 1e-9); northern and southern dials mirror (x mirrored) with the seasons swapped (tips, lit intervals, curve points, rendered hour lines); small changes (1e-6 degree or mm) move hour and declination lines by under 1e-4 of size (60 dials, 5 parameters). |
| G2.4 edge-case matrix | PASS | `src/edge.test.ts`: 11 latitudes (0, +-23.44, +-66.56, +-90, +-89.99, 45, -34) x 9 plane classes (horizontal, vertical, declining, inclined, parallel to the axis, meridian, equatorial, ceiling, north wall) x 5 outlines (rectangle, circle, ellipse, convex and concave polygon): 495 full renders, no violation, no exception. Plane parallel to the axis: no centre, parallel hour lines. Meridian planes: lit mornings (east wall) or afternoons (west wall) only. Sun grazing: no shadow at or below the 1e-9 threshold, finite above it. `simulate` finite over a day at 0, 66.56, 90 degrees. |
| G2.5 IR invariants and determinism | PASS | Same file: `checkInvariants` (finite coordinates, inside the outline within 1e-6 mm, provenance, unique ids) on every render above, on the gallery documents (`src/render.test.ts`), and on frames inside and outside the plate; byte-identical canonical serialisation in one process, across a JSON round trip of the document and across a separate Node process (SHA-256 compared); the document is not mutated. |
| G2.6 performance | PASS | `src/perf.gate.test.ts`, 240 entities (vertical declining dial, civil time with daylight saving, half-year analemmas, 10 minute hour lines, zodiac and month declination lines, Babylonian, Italian, unequal and sidereal hours, azimuth, altitude, horizon, furniture, numerals, border): warm median 3.8 to 4.2 ms over three consecutive runs (target 10 ms), cold 37 to 39 ms including JIT and the date table (target 150 ms). Stored baseline `packages/gnomonics/bench/baseline.json` (warm median normalised by a fixed reference loop); a ratio more than 20 percent above the baseline fails the test. A stress run of 600 random dials (random planes, outlines, casters, every family on, sidereal included; seed 4242, script not kept in the repository) gave a mean of 1.6 ms and a worst of 11.7 ms, so a few extreme dials exceed 10 ms. The baseline was re-recorded after the accurate astronomy kernel landed (warm median went from 1.9 to 3.8 ms). The test takes the best of up to 4 measurement attempts because the suite runs files in parallel workers; coverage runs skip the 20 percent guard (set `GNOMON_SKIP_BENCH_GUARD=1`) because instrumentation slows the kernel, the absolute targets still apply. |
| G2.7 coverage >= 95 % lines, >= 90 % branches | PASS | Measured for `packages/gnomonics/src` and `packages/drawing/src` together (tests excluded): lines 98.67 %, statements 97.68 %, branches 96.83 %, functions 94.61 %. The deprecated `skeleton.ts` is included at 72 % lines. Mutation testing: DEFERRED (order section 2.6). |

## Deviations and known issues

- Reading edges and noon gap of a style with physical thickness are not computed. The style footprint with thickness is drawn as a rectangle in the furniture layer. The reading-edge convention is not in `docs/conventions.md` and would need a source.
- The sunlit domain is applied by trimming (every family is cut where the Sun is below the horizon or behind the plane). No polygon of the domain is emitted. `horizonMask` trims declination, analemma, azimuth, altitude and horizon curves and the live shadow; hour lines are geometric and ignore it. The document has no field for a mask yet.
- Sidereal lines derive the right ascension from the declination and the half-year branch, using the largest solstice declination as the obliquity. Their accuracy is that approximation, not that of the astronomy kernel. Zodiac lines use the same obliquity.
- The astronomy kernel changed during this run (low-precision bodies, then the accurate ephemeris). Gate 2 tests do not depend on its accuracy except the simulate test of Paris at the 2026 solstice (azimuth within 2 degrees, altitude 63 to 65 degrees, apparent time within 0.05 h), the analemma-through-API test and `src/chain.test.ts`, which compares `simulate` shadow tips with a ray cast fed by astronomy-engine azimuth and altitude at 280 random instants on 4 planes (worst relative tip error 5.7e-4, tolerance 1 mm absolute within 500 mm).
- The gallery document `equatorial-rome` renders only outline, border and furniture (see `docs/MORNING_REVIEW.md`).
- `render` does not validate the document. Non-finite input gives non-finite output that `checkInvariants` reports; validation belongs to `@gnomon/document`.
- Text frames outside the plate are dropped, since the IR has to lie inside the outline.

## Decisions taken since the last gate

See `docs/DECISIONS.md`, entries "Phase 2". In short: drawing axes (U, V, n); straight hour lines for every caster; a point of the style line above the surface for reading the style shadow; analemma hour basis rules; zodiac and month lines; trimming rules; 0.02 mm sampling tolerance; additive Provenance fields; two additive bullets in `docs/conventions.md` section 7 (side of the centre the shadow falls on, equivalent location). No existing convention was wrong.

## Decisions needed from the owner

None blocking. Confirm that hour lines of a perpendicular gnomon or free nodus should be drawn only between the solstice curves (the nodus-read rule of the master plan), not extended to the dial centre.

## Risks for the next phase

- The exporters consume `Provenance` and layers; the new optional fields are additive.
- The astronomy kernel will change the numbers in the IR; the structure and the closed-form agreement do not depend on it. The performance baseline needs a re-record then.
- Perpendicular-gnomon dials with a tall gnomon (equatorial preset) can produce empty dials; the UI should warn when no hour line is inside the plate.

## Try it yourself (five minutes)

1. `pnpm exec vitest run packages/gnomonics packages/drawing` and check 130 tests pass.
2. Change a sign in `shadowPoint` in `packages/gnomonics/src/general.ts`: the closed-form tests fail.
3. In a Node REPL with tsx: `render(galleryDocument('declining-wall-analemmas-lyon'))` and look at the layers and provenance of the entities; `simulate(doc, Date.UTC(2026, 5, 21, 10, 0))` returns the Sun position, the apparent, mean and civil times and the shadow tip.
4. Print a gallery dial to SVG with the exporters and compare the hour lines with a textbook diagram (horizontal dial: check `tan(theta) = sin(lat) tan(H)` for the 3 pm line, H = 45 degrees).

## Owner actions still outstanding

- Review `docs/conventions.md` section 7 additions.
- Decide on a source for thick-style reading edges before they are implemented.
