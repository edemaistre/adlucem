# Shepherd's dial (column dial with a fixed horizontal peg)

Kernel module, pure TypeScript. Public API in `index.ts` (the orchestrator wires the export). Frames and signs follow `docs/conventions.md`.

## Model

Vertical cylinder of radius R (axis Up). A horizontal peg of length l sticks out radially from the surface at height z0, tip at radius R + l. The pattern is the unrolled surface: width 2 pi R (x, along the arc, mm), height H (y, up the axis, mm), origin at the base, left edge.

## Reading convention (stated exactly)

- The peg is fixed in the cylinder at one of several date positions (columns), one per month by default. The user puts the peg in the hole of the current date and **turns the cylinder until the peg points at the Sun** (the peg azimuth equals the solar azimuth; the peg shadow is then the vertical line directly below it on the column).
- The hour is **read at the shadow of the peg tip on that column**, at height `y = z0_k - l tan(h)`, with `sin h = sin(phi) sin(delta_k) + cos(phi) cos(delta_k) cos(H)`. The reading depends on the solar altitude only, so a morning hour and its afternoon mirror (11 and 13, 10 and 14, ...) share one line; the instrument alone does not tell morning from afternoon. Lines are labelled with both ("11-13"), noon is the lowest line. Hours are apparent solar time.
- Hour lines drawn on the pattern join the marks of one hour on every column (straight segments between columns; only the vertices on the column axes are physical readings). Runs of valid marks are separate polylines when a mark is missing (Sun below the horizon, or off the pattern).
- Orientation of the cylinder: `cylinderAzimuthRad` is the compass azimuth (north 0, clockwise) of the outward normal at the left edge (x = 0). The outward azimuth at arc position x is `cylinderAzimuthRad - x / R`; seen from outside the pattern x grows to the right. The reading position for column k is `cylinderAzimuthFacingSun`.
- Declination per column: default is the mid-month (15 Jan ... 15 Dec of `year`, default 2027) apparent declination from `@adlucem/astro` (`leapCycleMean`). A column can be given any declination in [-30, 30] degrees and a vertical offset (`offsetMm`, peg hole lower than the common height z0).

## Layers

hours (hour polylines), declination (one dashed column line per date position), furniture (height ruler on the left edge), construction (common peg level), text (month and hour labels), cut (outline, peg holes), engrave (peg position rings). Analemma: none (hours are apparent time; equation of time is not drawn).

## API

`validateShepherd(params)` returns `{ ok, errors, resolved }` and never throws. `renderShepherd(params)` returns Drawing IR (empty IR when invalid). `simulateShepherd(resolved, sunEnu, k, cylinderAzimuthRad?)` returns the shadow state for any cylinder orientation (closed-form ray cast). `hourMark`, `hourAngleFromShadowHeight`, `shepherdHours`, `defaultDatePositions`, `unrollToCylinder`, `cylinderToUnroll`, `pegAzimuth`, `cylinderAzimuthFacingSun`, `sinAltitude`.

## Oracle

`shepherd.test.ts` casts the Sun's ray through the peg tip physically (marching plus bisection on the ray parameter against the cylinder surface, no algebra shared with the kernel), unrolls the hit from its definition, and compares to the drawn vertices, `hourMark`, `simulateShepherd`, `unrollToCylinder` and `hourAngleFromShadowHeight` over seeded random latitudes, declinations, hours, radii and peg geometries, with a tolerance of 1e-9 of the pattern size.
