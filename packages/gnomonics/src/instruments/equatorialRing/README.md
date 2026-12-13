# Equatorial ring (armillary equatorial band)

Kernel module, pure TypeScript (no clock, no randomness, no host API). Not yet exported from `packages/gnomonics/src/index.ts`: the orchestrator wires `./instruments/equatorialRing/index.ts`.

A band of radius R and width w lies in the equatorial plane's cylinder about the polar axis (docs/conventions.md section 4, `a = (0, cos lat, sin lat)`). Two readings, selected by `reading`:

- `'rod'` (a): a thin rod along the axis through the centre. Its shadow is the Sun's hour circle, so the mark of hour h is at arc `15 deg` per hour exactly: pattern `x = sigma R H`.
- `'pinhole'` (b): a small aperture in the band; the light spot lands on the opposite inside of the band. Because the aperture is on the band, the spot is the second end of a chord of the circle: the arc is `30 deg` per hour (inscribed angle), `x = 2 sigma R (H - Hp)`, and the date is read along the width: `y = sigma (z_h - 2 R cos(H - Hp) tan d)`. The date lines are therefore cosine-shaped curves. The aperture height `z_h` is the date slider of a ring dial: `apertureHeightForDeclination(R, d) = 2 R tan d` puts the noon spot of declination d on the band mid line.

## Public API (`index.ts`)

- `EquatorialRingParams`: `latitudeDeg`, `radiusMm`, `widthMm`, `reading`; optional `rodHalfLengthMm`, `apertureDiameterMm`, `apertureHourAngleDeg`, `apertureHeightMm`, `firstHour`, `lastHour`, `year`, `leapCycleMean`, `analemmaMeanHours`, `minLitMm`.
- `validateEquatorialRingParams(p): ParamError[]` (never throws), `resolveParams`.
- `renderEquatorialRing(p): DrawingIR` (empty IR on invalid input), `renderEquatorialRingDetailed(p): { ok, ir, errors, info }`.
- `simulateEquatorialRing(p, declinationRad, hourAngleRad)` and `simulateEquatorialRingAt(p, longitudeDeg, instantMs)`: `RingState | { ok: false, errors }`.
- `unrollToBand(p, pointEnuMm)` (3D point of the band, ENU, ring centre at the origin, to pattern mm) and `bandToEnu(p, xMm, yMm)`.
- `equinoxBlackoutDays(p, year)`, `apertureHeightForDeclination(R, d)`.

## Pattern (the flattened band)

Length `2 pi R`, height `w`, IR bounds `[-pi R, -w/2, pi R, w/2]`, mm, y up. The reader stands inside the ring, visible pole above the head (`up = sigma a`; `sigma = +1` for latitude >= 0, `-1` otherwise) and looks at the origin point: `x` to the reader's right, `y = sigma z`. Origin: the noon shadow point (rod), the point opposite the aperture (pinhole, so the aperture is on the seam at `x = +-pi R`, drawn as two arcs). Summer is at the bottom, winter at the top, in both hemispheres (texts `SUMMER`, `WINTER`). Afternoon is to the right in the northern hemisphere and to the left in the southern.

Layers used: `cut` (outline, aperture), `hours` (hour marks full, half-hours dashed), `declination` (21st of each month; lines within 0.7 degree are merged at their mean and labelled together), `analemma` (mean solar hours, default 12 h, from the daily declination and equation of time of `@adlucem/astro`), `furniture` (noon mark), `construction` (mid line), `text` (numerals, date labels, WINTER/SUMMER). `engrave` is not used.

## When the band is dark (documented, tested against the ray cast)

Let t = R tan d.

- Rod: the rod point at height zr is lit only if `|zr + t| > w/2`, and its shadow lands at `z = zr - t`. The lit strip of the band on the rod shadow line has length `min(w, 2 R |tan d|)`: zero at the equinoxes (the Sun is in the plane of the band, which shades the whole inside), growing to the full width when `2 R |tan d| >= w`. Date lines (the edge of the lit strip, `z = sign(d) w/2 - 2t`) are therefore drawn only when the strip is at least `minLitMm` and less than the width. `info.omitted` lists the others with the reason; `equinoxBlackoutDays` lists the days of a year with no readable shadow. The rod must be long enough (`rodHalfLengthMm`) for the shadow to reach the band.
- Pinhole: no light when `cos(H - Hp) <= 0` (Sun on the inner side of the aperture: half of all hour angles), and no spot on the band when `|z_h - 2 R cos(H - Hp) tan d| > w/2` (reason `spotOffBand`). With the aperture at mid height this needs `w >= 4 R |tan d|` at noon, so a narrow band works only around the equinoxes unless the aperture is moved as a slider. `simulate*` returns the `reason`.
- Both: the Sun below the horizon (`reason: sunBelowHorizon`, flag `sunUp`); the model has no horizon or mount.

## Oracle

`oracle.ts` (test only) casts the Sun's ray from the rod or aperture onto the band cylinder with a generic ray-cylinder quadratic in ENU, the Sun from altitude and azimuth, and reads pattern coordinates through the reader's viewpoint. `equatorialRing.test.ts` compares with the IR to 1e-9 of the pattern size (measured maxima are printed by the last test; all below 1e-10).
