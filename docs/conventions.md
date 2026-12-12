# Conventions

Single source of truth for frames, signs, units and time. Every kernel function documents which section it follows. A convention is changed here first, then in code, never the other way round.

Statuses: formulas marked **[derived]** were derived for this project and are checked numerically by tests (an independent oracle or a ray-cast). Statements about other authors' conventions are marked **[to verify]**: they were not checked against the source book during the overnight run and must not be relied on until the owner or a later session has done so. The kernel uses only the conventions of sections 1 to 8.

## 1. Units and numeric types

- Angles in the public API of `astro` and `gnomonics` are **radians** (`number`). The Dial Document stores **degrees** (human readable) and converts at the boundary, once.
- Lengths on the dial are **millimetres**. Heights, offsets and outlines are millimetres. Site elevation is metres.
- Times are `Instant` values: **milliseconds since 1970-01-01T00:00:00Z on the UTC scale**, proleptic Gregorian, POSIX day length (no leap-second smearing in the number itself). Leap seconds and ΔT are applied inside `astro` when converting to TT or UT1.
- Julian Dates are `number` (double). Julian centuries from J2000.0 are `T = (JD_TT − 2451545.0) / 36525`.
- No kernel function reads the clock. "Now" is an argument supplied by the caller.
- Non-finite values never leave the kernel: functions either return a finite number, or return an explicit `null` / tagged result documented at the function.

## 2. Time scales

| Scale | Symbol | Meaning |
|---|---|---|
| UTC | | civil time scale with leap seconds; what `Instant` encodes |
| TAI | | `TAI = UTC + (TAI−UTC)`, integer seconds from 1972, from the IANA `leap-seconds.list` |
| TT | | `TT = TAI + 32.184 s`; the argument of the ephemeris |
| UT1 | | Earth rotation time; `UT1 = TT − ΔT` |
| ΔT | `TT − UT1` | seconds; model with a stated uncertainty (see `docs/error-budget.md`) |

- Hour angles use UT1 through Greenwich apparent sidereal time. Positions of the Sun are functions of TT.
- Before 1972 (no leap seconds) the `Instant` is interpreted as UT-like and TT is `UT + ΔT`; the conversion function documents this.

## 3. Angles and signs

| Quantity | Symbol | Range | Sign / origin |
|---|---|---|---|
| Latitude | φ | [−90°, +90°] | **north positive** |
| Longitude | λ | (−180°, +180°] | **east positive** (ISO 6709, IANA) |
| Declination of the Sun | δ | | north positive |
| Right ascension | α | [0, 360°) | eastward from the vernal equinox |
| Local hour angle | H | (−180°, +180°] | **zero at upper culmination, positive westward (afternoon)**. Local apparent solar time = 12 h + H / 15°/h |
| Azimuth | A | [0, 360°) | **from North, clockwise (N 0°, E 90°, S 180°, W 270°)** |
| Altitude | h | [−90°, +90°] | above the mathematical horizon, positive up |
| Equation of time | EoT | | **apparent minus mean solar time**; positive when the Sun is ahead (early November about +16 min, mid February about −14 min). Local mean solar time = apparent − EoT |

Hour angle, local apparent time, mean time and clock time:

```
H            = GAST(UT1) − α + λ                      (apparent sun, λ east positive)
apparent     = 12 h + H/15
mean (local) = UT1 + λ/15 [hours]   = apparent − EoT
zone time    = UT1 + zoneOffset  (zone meridian λz = 15° × standard offset in hours)
civil clock  = zone time + DST shift
longitude correction (apparent time read on the dial → clock) = (λ − λz)/15 hours: a place east of its zone meridian has its Sun early
```

## 4. Frames

All frames are right-handed.

- **ENU (local horizon frame).** x = East, y = North, z = Up. Origin at the site.
- **Sun direction.** Unit vector from the observer towards the Sun, in ENU, from azimuth A and altitude h:
  `s = (cos h · sin A, cos h · cos A, sin h)`.
- **From (φ, δ, H)** **[derived]**:
  ```
  sin h        = sin φ sin δ + cos φ cos δ cos H
  cos h sin A  = −cos δ sin H
  cos h cos A  = sin δ cos φ − cos δ sin φ cos H
  s_ENU        = ( −cos δ sin H,  sin δ cos φ − cos δ sin φ cos H,  sin φ sin δ + cos φ cos δ cos H )
  ```
  Checks: at H = 0 in the northern hemisphere with φ > δ the Sun is due South (A = 180°); H > 0 puts the Sun in the west (sin A < 0, A in (180°, 360°)).
- **Polar axis direction in ENU:** `a = (0, cos φ, sin φ)`, pointing to the **north** celestial pole for every φ (below the horizon in the southern hemisphere). A style is a line; its physical end points to the visible pole, the line is the same.
- **Celestial frame.** Only used inside `astro`: true equator and equinox of date for apparent places.

## 5. Plane orientation (the receiver)

A plane is described by the azimuth of its **outward normal** (the side the viewer and the Sun are on) and its **tilt from the horizontal**.

- `A_n` (`normalAzimuthDeg`): azimuth of the horizontal projection of the outward normal, from North clockwise.
- `τ` (`tiltDeg`): angle between the plane and the horizontal plane. `τ = 0` faces straight up (horizontal dial), `τ = 90` is a vertical wall, `τ = 180` faces straight down (ceiling).
- Outward normal **[derived]**: `n = (sin τ sin A_n, sin τ cos A_n, cos τ)`.
- In-plane axes: `v` = direction of steepest ascent in the plane, `u = v × n`, so that `(u, v, n)` is right-handed and `n` points at the viewer:
  ```
  v = ( −cos τ sin A_n, −cos τ cos A_n, sin τ )
  u = v × n
  ```
  Vertical wall facing south (A_n = 180°, τ = 90°): n = (0, −1, 0), v = Up, u = East (a viewer facing the wall, looking north, has east on the right). Horizontal dial (τ = 0): v = (−sin A_n, −cos A_n, 0), the direction opposite to A_n.
- **In-plane rotation** `ρ` (`rotationDeg`, counter-clockwise as seen by the viewer, i.e. from `u` towards `v`) rotates the dial drawing about the plane origin: `(x', y') = R(ρ)(x, y)`. It never changes the physics; it re-orients the drawing on the receiver.
- **Preset convention for horizontal dials.** Northern hemisphere: `A_n = 180°` so `v` is North and the numeral XII is at the top, pointing to the pole. Southern hemisphere: `A_n = 0°` so `v` is South and XII is at the top, pointing to the visible pole.
- A plane point is `(x, y)` in millimetres on `(u, v)`; the third coordinate `z` is the height above the surface along `n`. The Drawing IR uses `(x, y)` with **y up** (same as `v`). SVG exporters flip y; DXF and PDF do not.
- **Sunlit test.** With `s' = (s·u, s·v, s·n)`, the face is lit when `s'_z > 0` and the altitude `h > 0`. The shadow of a point at height `z > 0` exists only then.

## 6. Mapping to wall declination and inclination

These are the quantities people measure. The kernel converts them to `(A_n, τ)` at the document boundary.

- **Vertical wall, northern hemisphere.** Wall declination `D` (from the South, positive towards the West): `A_n = 180° + D`, `τ = 90°`. A wall facing south-west has `D = +45°`, `A_n = 225°`.
- **Vertical wall, southern hemisphere.** The reference direction is the North: `A_n = 0° + D_S` with `D_S` positive towards the East is the usual choice in the field **[to verify]**. The kernel does not need it: the document stores `A_n` directly and the user interface offers a compass bearing of the wall's normal, which is hemisphere independent.
- **Inclined planes.** Reclination from the vertical `r = 90° − τ`: positive for planes leaning back and facing up (`τ < 90°`), negative for planes leaning forward and facing down (`τ > 90°`). Therefore `τ = 90° − r`.
- Compass bearings of a wall's normal: use `A_n` directly.

## 7. Shadow geometry

- **Nodus (a point) casting onto the plane.** Nodus at plane coordinates `(x_n, y_n, z_n)`, `z_n > 0`; Sun direction `s' = (s'_x, s'_y, s'_z)` in plane axes, `s'_z > 0`. Shadow point **[derived]**:
  ```
  P = ( x_n − z_n s'_x / s'_z ,  y_n − z_n s'_y / s'_z )
  ```
- **Style line.** The line through the point `Q` (plane coordinates plus height) with direction `a'` = `a` expressed in plane axes. The dial centre `C` is the point where this line meets `z = 0` when `a'_z ≠ 0`; it does not exist when the style is parallel to the plane (`a'_z = 0`).
- **Hour line of an hour angle H on a polar-style dial** (vector closed form, **[derived]**, independent of the nodus-trace path). Let `s0(H)` be the sun direction for `δ = 0` at hour angle `H` (section 4), `m = a × s0`, then the hour line is the intersection of the plane through the axis with the dial plane: direction `d = n × m` in ENU, projected on `(u, v)`, through `C`. The shadow falls on the side opposite to the Sun.
  - Horizontal dial (`τ = 0`, `A_n = 180°`): `tan θ = sin φ tan H`, `θ` measured from the noon line (North) towards the East.
  - Vertical wall facing south: `tan θ = cos φ tan H`, `θ` measured from the downward vertical.
  - Equatorial plane (normal along `a`): hour lines are radial, spaced `15°` per hour exactly.
- **Which side of the centre the shadow falls on** **[derived, tested in `packages/gnomonics`]**. With `a'_z = n . a` (the sine of the signed style height), the shadow of the style lies on the ray from `C` with direction `sign(n . a) * d_p`, where `d_p` is `d = n x (a x s0)` projected on the plane. In plane axes `d = a (n . s0) - s0 (n . a)`. Trigonometric form: `ray = sigma cos(D) b - sin(SH) sin(D) (n x b)`, `sigma = sign(n . a)`, `sin(SH) = |n . a|`, `b` the unit projection of the axis on the plane, `D = H - Hs`, `tan(Hs) = -n_e / (n . m_c)` with `m_c = (0, -sin(lat), cos(lat))` (Hs is the hour angle at which the Sun lies in the plane through the axis and the normal). When `n . a = 0` (plane parallel to the axis) the hour lines are parallel to `b` at offset `-z tan(D)` along `n x b` from the foot of the style, `z` being the height of the style point.
- **Equivalent location** **[derived, tested]**: a plane with normal `n` is the horizontal plane of a place at latitude `asin(n . a)` whose local noon is at hour angle `Hs` of the actual place.
- The general path computes each hour line as the locus of nodus shadows over a range of `δ` at fixed `H`; the closed-form path uses the vector form or the trigonometric formulas above. Gate 2 requires both to agree.
- **Declination lines.** Locus of nodus shadows at fixed `δ`, `H` varying over the lit range; a conic section. **Mean-time and civil-time lines (analemmas).** Locus of nodus shadows for a fixed mean or civil time over a year; `(δ, EoT)` come from the astronomy kernel at a stated epoch (leap-cycle mean).

## 8. Dial document conventions

- Dial plane origin is the reference point of the document; the outline is positioned by its centre `(cx, cy)` relative to it.
- Heights are measured along `n` from the surface. A nodus below the surface (`z ≤ 0`) is rejected by validation.
- Style length is measured along the style axis from the foot.
- Degrees in files, radians in code, millimetres everywhere on the drawing.

## 9. Mapping to the literature **[to verify]**

None of these entries was verified against the books during the overnight run. They are a reading list for the owner, not a specification.

| Quantity | Kernel | English (Waugh, Rohr) | French (Savoie) | Italian | German | Astronomy (Meeus) | NREL SPA (Reda and Andreas) |
|---|---|---|---|---|---|---|---|
| Azimuth origin | North, clockwise | often North or South, check per book | often from the South, westward | check | check | **South, westward** | North, eastward (also gives an astronomer's azimuth) |
| Wall declination | `A_n − 180°` in the north | from the South, west positive | déclinaison gnomonique, from the South | declinazione | Deklination der Wand | | |
| Hour angle | zero at noon, west positive | same | angle horaire, same | angolo orario | Stundenwinkel | same | same |
| Inclination / reclination | `r = 90° − τ` | from the vertical | inclinaison / réclinaison | inclinazione | Neigung | | |
| Longitude | east positive | east or west depending on book | east in current texts | | | Meeus: **west positive** in *Astronomical Algorithms* | east positive |

## 10. Glossary (English, French)

| English | Français |
|---|---|
| sundial | cadran solaire |
| gnomon | gnomon |
| style (polar style) | style (style polaire) |
| nodus | nodus |
| hour line | ligne horaire |
| declination line | ligne de déclinaison, arc diurne |
| analemma | analemme |
| equation of time | équation du temps |
| apparent solar time | temps solaire vrai |
| mean solar time | temps solaire moyen |
| civil time, zone time | heure légale |
| longitude correction | correction de longitude |
| wall declination | déclinaison gnomonique du mur |
| inclination, reclination | inclinaison, réclinaison |
| dial centre | centre du cadran |
| substyle line | sous-stylaire |
| style height | hauteur du style |
| noon line | méridienne |
| horizontal, vertical, equatorial, polar dial | cadran horizontal, vertical, équatorial, polaire |
| Babylonian, Italian, unequal hours | heures babyloniennes, italiques, temporaires |
| true scale | échelle réelle |
