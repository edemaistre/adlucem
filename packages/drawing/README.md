# @adlucem/drawing

The Drawing IR (`src/ir.ts`): entities in millimetres, y up, on the layers hours, declination, analemma, furniture, construction, text, cut, engrave. Every entity has an id and a provenance.

- `clipPolyline(points, region)`, `segmentIntervals`, `pointInRegion`, `regionBounds`, `clipPolygonToConvex`: exact parametric clipping to a rectangle, circle, ellipse or polygon (convex or not).
- `sampleCurve(f, t0, t1, { toleranceMm, focus })`: adaptive sampling; the midpoint of every segment is within `toleranceMm` of the chord, outside the `focus` box segments are not refined; boundaries between defined and undefined parts are found by bisection.
- `checkInvariants(ir, region?)`: finite coordinates, inside the outline within 1e-6 mm, provenance, unique ids, valid styles.
- `serializeIR(ir)` / `canonicalStringify`: sorted keys, `-0` written as `0`, shortest round-trip numbers; identical IR gives identical bytes.

IR changes are additive only (optional provenance fields `reads`, `family`, `hours`, `timeBasis`, `azimuthDeg`, `altitudeDeg`, `branch`).
