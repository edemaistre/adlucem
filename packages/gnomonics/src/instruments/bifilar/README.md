# Horizontal bifilar dial (Foster-Mayall / Michnik type)

Kernel instrument: two horizontal wires above a horizontal plate. The time is read where the two wire shadows cross. Pure TypeScript (no clock, no randomness, no host API), radians inside, millimetres on the drawing, y up. Frames and signs follow `docs/conventions.md` (sections 4, 5, 7). Public API: `index.ts`. Not wired into `packages/gnomonics/src/index.ts` (the orchestrator does that).

## Public API

```ts
import { renderBifilar, renderBifilarDetailed, simulateBifilar, validateBifilar, classicalBifilar } from '.../instruments/bifilar/index.ts';

classicalBifilar({ latitudeDeg, longitudeDeg, heightMm?, sizeMm?, equalSpacing? }): BifilarParams
validateBifilar(params): BifilarIssue[]                 // [] when usable; never throws
renderBifilar(params): DrawingIR                         // empty IR (no entities) when the parameters are invalid
renderBifilarDetailed(params): { ir, info, errors }      // info: hour centre, footprint crossing, post feet, notes on omissions
simulateBifilar(params, instantMs): { state, errors }    // wire shadows, crossing and the time read back at one instant
```

Parameters (`BifilarParams`): `latitudeDeg` (north +), `longitudeDeg` (east +, only used by `simulateBifilar`), `wires: [W1, W2]` with `footMm` (plate point below the wire), `bearingDeg` (footprint direction, counter-clockwise from the drawing +x axis, an axis so 0 = 180), `heightMm` (> 0) and optional `lengthMm` (centred on the foot point; default: spans the plate), `outline` (rect, circle, ellipse, polygon as in the Dial Document, drawing coordinates), optional `normalAzimuthDeg` (default 180 north / 0 south), `rotationDeg` (default 0), `hours {first,last,stepMinutes}` (default 5, 19, 60), `declinationsDeg` (default the seven zodiac declinations), `analemmaHours` (mean solar time, default none), `obliquityDeg` (23.44), `minAltitudeDeg` (0.5), `toleranceMm` (0.02), `epochYear` (2026), `leapCycleMean` (false), `numerals` (true). Wires and outline are in drawing axes, so the in-plane rotation never changes the physics.

Layers: `cut` (outline), `hours`, `declination`, `analemma`, `furniture` (wire footprints, dashed; post foot marks, circles), `construction` (hour centre, footprint crossing), `text` (numerals, wire height labels). Provenance on every entity: kinds `outline`, `hour`, `declination`, `analemma`, `wireFootprint`, `wireFoot`, `hourCentre`, `footprintCrossing`, `numeral`, `wireLabel`. The IR has no field for "read by the crossing of two wire shadows", so `reads` is left unset and the label says it (no IR change was made).

## Derivation (all [derived], checked by `bifilar.oracle.test.ts`)

Wire i passes through plate point `p_i` at height `h_i` with unit direction `e_i` (plate axes). For a Sun direction `s' = (sx, sy, sz)` on the plate axes, `sz > 0`, put `g = (sx, sy) / sz`. The Sun ray through the plate point X meets both wires exactly when

```
rhs = (h2 - h1) g - (p2 - p1),   a = cross(e2, rhs) / cross(e1, e2),   X = p1 + a e1 - h1 g
```

(the segment between the wire points is parallel to the Sun; the shadow of the point of W1 at parameter `a` is X, and the same X is the shadow of the matching point of W2). X is affine in g. Three consequences, valid for ANY two horizontal, non-parallel wires at different heights:

1. **Hour lines are straight.** At a fixed hour angle H, `g` is a projective (Moebius) function of `t = tan(dec)`, hence the locus over the year is a straight line. It is drawn as the segment for `dec` in `[-eps, eps]` (eps = obliquity), restricted to Sun altitude >= `minAltitudeDeg`.
2. **All hour lines meet at one point C**, the crossing for the Sun at the celestial pole (`dec = 90 degrees`, `g` independent of H). C does not exist on the equator (then the hour lines are parallel).
3. **Declination lines are conics**: at fixed `dec` the crossing over the lit hour angles `H` is the curve `X(g(H))`, sampled adaptively to `toleranceMm`.

**Classical arrangement** (wire 1 east-west at height h1, wire 2 north-south at height h2, footprints crossing at the origin; ENU axes): `X = (-h2 gx, -h1 gy)`; hour line of hour angle H:

```
h1 cos(H) X - h2 sin(lat) sin(H) Y = h1 h2 cos(lat) sin(H)
```

All hour lines pass through `C = (0, -h1 cot(lat))` (on the meridian, away from the pole) and the line of hour angle H makes the angle `theta` with the meridian where

```
tan(theta) = (h2 / h1) sin(lat) tan(H)
```

**Relation of the wire heights to latitude**: the hour lines are 15 degrees per hour, like an equatorial dial, exactly when `h1 = h2 |sin(lat)|` (the east-west wire is `|sin lat|` times as high as the north-south wire). `classicalBifilar` uses this by default. Other height ratios give the same family of straight lines through C with the angles scaled by `(h2/h1) sin(lat)`. At lat = 0 the hour lines are parallel (`X = h2 tan(H)`).

**Inverse reading** (`sunFromPoint`): the Sun ray from a plate point P must lie in the plane through P and wire 1 and in the plane through P and wire 2; its direction is the cross product of the two plane normals. This gives the hour angle and declination that put the crossing at P, used by `simulateBifilar` (`readApparentTimeHours`).

## Limits, clipping and omission rules

- Everything is clipped exactly to the outline. A clipped end of a sampled curve lies on a chord, within `toleranceMm` of the curve (measured worst 0.0192 mm for 0.02); clipped ends of straight hour lines are exact.
- The shadow lines are never parallel for accepted parameters: validation rejects parallel wires (`|sin(angle)| < 1e-6`) and equal heights (the wires would touch and the instrument would be a nodus dial). The crossing exists whenever the Sun is above the plate, and runs to infinity at the horizon, so nothing is drawn below `minAltitudeDeg` (the crossing function returns null when the Sun is not above the plate, `sz <= 1e-9`).
- An hour line whose Sun is below `minAltitudeDeg` for the whole declination range, or that misses the plate, is omitted; a declination line whose Sun never reaches that altitude (polar night), or that misses the plate, is omitted; each omission adds a sentence to `info.notes`.
- A wire post foot mark is drawn only when the foot is on the plate; a spanning wire (no `lengthMm`) has its posts at the plate edge. Numerals, labels and the two construction markers that would fall outside the plate are omitted (`info.centreMm` still gives the position of C).
- Only horizontal wires are supported (tilted wires make the hour loci conics and allow parallel shadows; not done).
- Plate: horizontal (tilt 0). The caster is the pair of wires; the Dial Document has no field for it yet.

## Tests

`bifilar.oracle.test.ts`, oracle in `oracle.ts` (a physical ray cast written independently: Sun direction by vector decomposition, shadow of wire points projected along the ray, intersection of the two shadow lines, back-cast through the two planes). Tolerance `1e-9 x` dial size. Measured agreement is printed by the tests; see the final report of the run.
