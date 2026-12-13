# Horizontal analemmatic dial

Kernel instrument: a dial laid on the ground (garden or plaza) whose hour points lie on an ellipse and whose vertical gnomon (a stick, or a standing person) is moved along the north-south axis according to the date. Pure TypeScript, radians inside the geometry, millimetres and y up on the drawing, origin at the centre of the ellipse, x east, y north (conventions.md sections 1 to 5). Time basis: apparent solar time.

## Geometry (derived here from conventions.md section 4 and 7)

With the Sun direction `s` of section 4 and a vertical stick of height `g` with its foot at `(0, yd)`, the shadow of the tip is at `foot - g (s_x, s_y) / s_z`, in the direction `(cos d sin H, cos d sin p cos H - sin d cos p)` from the foot (`p` latitude, `d` declination, `H` hour angle). The shadow line passes through `E(H) = (a sin H, a sin p cos H)` exactly when `yd = a cos p tan d`. Therefore:

- hour points: ellipse with semi-axis `a` east-west and `a |sin p|` north-south, point `(a sin H, a sin p cos H)`, `H = 15 deg (hour - 12)`;
- date scale: the gnomon foot on the meridian at `y = a cos p tan d`;
- the reading is the direction of the shadow of the stick: its line passes through the hour point. The shadow of the TIP lands on the hour point only for `g = a s_z / cos d` (function `tipHeightMm`); for a fixed stick the tip is on the same line, nearer or farther than the hour point. This is why the oracle checks distance from the hour point to the shadow line, and checks the tip itself only for that height.
- the gnomon height `g` does not change the hour points or the date scale; it sets the shadow length (`g / s_z`).
- Southern hemisphere: same formulas, the ellipse is mirrored (negative `a sin p`), noon point at the south. Latitude must satisfy 1 <= |latitude| <= 89 degrees (at the equator the ellipse degenerates to a segment).

## Public API (index.ts)

- `AnalemmaticParams`, `validateAnalemmatic(params): ParamError[]` (never throws), `resolveParams`.
- `tryRenderAnalemmatic(params): { ok: true, ir } | { ok: false, errors }`, `renderAnalemmatic(params): DrawingIR` (empty IR on invalid input).
- `simulateShadow(params, declinationRad, hourAngleRad): ShadowState`: foot, tip shadow, shadow length and direction, hour point read, residual.
- Geometry helpers: `hourPoint`, `hourAngleOfHour`, `gnomonOffsetMm`, `declinationAtOffset`, `tipHeightMm`, `sunEnu`, `dateMarks`, `hourMinutes`.
- `stakeOutTable(params): { ok, table | errors }`: hour points, date scale positions, semi-minor axis, foci and string-loop length (`2a + 2c`), mm relative to the centre, rounded to 0.001 mm.

## Drawing IR layers

hours (ellipse, hour points), declination (date scale line, ticks), furniture (meridian, east-west axis, centre), construction (auxiliary circle and projection lines, optional), text (numerals on whole hours, date labels, note), cut (outline, bounding box of everything plus margin), engrave (border). The `analemma` layer is not used: the dial has no analemma curves (the date scale replaces them). Every entity carries provenance (`kind`, `label`, and `hours`, `hourAngleDeg`, `declinationDeg`, `dateIso`, `timeBasis` where they apply).

Date scale: month ticks at the 1st of each month (labels west of the meridian, a label is skipped when it would be closer than 1.15 text heights to the previous one) and the two solstices and two equinoxes (labels east of the meridian). Declinations are the apparent declinations of the astronomy kernel at 12:00 UTC (equinoxes and solstices at the instant of the ecliptic longitude crossing) for the chosen `year`.

## Not done

- Civil time and longitude correction: hours are apparent solar time only. A shifted hour point for civil time (equation of time) is not drawn.
- Not checked against books (conventions.md section 9 status applies); checked only by the ray-cast oracle in `analemmatic.test.ts`.
- Atmospheric refraction, finite size of the Sun and the width of the stick are not modelled.
- The inverse reading (hour from a measured shadow direction) is not provided.
