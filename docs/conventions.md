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
zone time    = UTC + zoneOffset  (zone meridian λz = 15° × standard offset in hours). A clock follows UTC, the Sun follows UT1: the identities below hold with an extra term −(UT1 − UTC), at most 0.9 s, which the kernel takes from IERS data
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
- **Style direction of a style parallel to the plane** **[project choice]**. The style rises away from the surface: its direction is the polar axis, flipped when `n . a < -1e-9`. When `|n . a| <= 1e-9` (polar and meridian planes) the polar-axis direction is kept as it is, so that the position of the nodus along the style does not depend on the sign of rounding noise.
- **Reading edges of a style with thickness** **[project choice, derived geometry, tested in `packages/gnomonics`]**. A polar style of thickness `t` (`thicknessMm`, measured across the style) is a plate whose central plane `Pi` contains the style line and the plane normal `n`. Let `b` be the unit projection of the style direction on the dial plane (the substyle direction) and `w = n x b`, in plane axes `w = (-b_y, b_x)`. The plate touches the dial plane along a strip of width `t` around the substyle line, and its free edge is two parallel lines, the style line shifted by `+(t/2) w` and by `-(t/2) w`. Each edge casts the hour line of the thin style shifted by the same vector: the line through `C + e (t/2) w`, direction `d` unchanged (`e = +1` or `-1`), because the shifted line meets the plane at `C + e (t/2) w` and casts a shadow line of the same direction. The shadow of the plate is the region swept between the strip and those two lines; its visible boundary is the line farther from the strip. **The hour line is drawn for the reading edge: the edge whose shadow line is that outer boundary**. With `d` the direction of the thin shadow ray from `C`, `e = sign((b x d)(b . d))` (2D cross and dot products in plane axes). The other edge's shadow line lies inside the shadow and is hidden. For a Sun on the usual side of the substyle line (|D| < 90 degrees, `D = H - Hs`) this is the edge on the far side from the Sun, `e = -sign(s . w)` up to a constant sign that depends on `sign(n . a)`; past `D = 90 degrees` (the Sun behind the plane perpendicular to the substyle line, for example 5 h on a horizontal dial at 45 degrees north in summer) the outer boundary changes edge, and the rule above is the one that follows the physical shadow. When `b x d = 0` (the Sun lies in `Pi`: the substyle hour, noon on a dial that faces the meridian) the shadow region is the strip and both lines bound it: both are drawn, the noon gap. Its width is `t` on the substyle line (the two lines are `t` apart there) and `t |w x d|` for a line of direction `d`. The shadow fills the gap exactly at that hour. The opposite choice (the inner boundary, cast by the edge nearest the strip) would make the morning and afternoon lines overlap at noon; it is not used. For a style parallel to the plane (no dial centre, hour lines parallel to `b`) the shadow band lies between the strip and the shadow of the free edge, shifted away from the Sun, and `e = -sign(s . w)`. The convention is the project's own choice, not taken from a book: it should be checked against the literature (section 9 style) before the numbers are relied on for a fabricated dial. Only hour lines read the style edge, so only they change: declination lines and analemmas read the nodus on the central line and are unchanged. A thickness on a style perpendicular to the plane (no substyle direction), on a perpendicular gnomon or on a free nodus has no reading edge. In the Drawing IR the extra noon line has the id suffix `-b` and every edge line carries `Provenance.readingEdge` (`plus` or `minus`, the side of `Pi` along `w` or opposite).
- **Zodiac and sidereal lines** **[derived]**. A zodiac line is the declination line of the apparent declination of the Sun at the instant its apparent ecliptic longitude equals `30 k` degrees (ingress solved with `sunLongitudeCrossing`, declination from `sunApparent`, so latitude, nutation and the true obliquity are included; mean of four years with the leap-cycle mean). Ingresses symmetric about an equinox or solstice differ by under 0.0005 degree and share one line at their mean (merge threshold 0.002 degree). A line of local sidereal time `k` hours is the locus of the nodus shadow at `(dec, H = 15 k - alpha)` over the year, with `alpha` the apparent right ascension of date; `(dec, alpha)` come from a daily table of `sunApparent` at 12:00 UTC, interpolated linearly between days.
- **Civil clock labels of the straight hour lines** **[project choice, derived]**. The line at apparent hour `t` is drawn at hour angle `H = 15 (t - 12) + L` degrees, `L = lon - zm` when `hours.longitudeCorrected` and `0` otherwise (`zm` the zone meridian, section 3). With `time.basis = 'civil'` and `time.daylightSaving = true`, and only when the zone has a summer shift `d > 0` hours in the epoch year (`d` is the largest value of `utcOffset - standardOffset` at mid-month of the epoch year, from the time zone provider), the numeral and the subdivision label of that line carry the **civil clock hour shown by the watch when the dial reads `t`**, with the Sun at its mean position (equation of time 0, which is its yearly average): `c(t) = t - (lon - zm) / 15 + d` hours when not longitude corrected, and `c(t) = t + d` when longitude corrected (the line is at apparent hour `t + L/15`, and the mean Sun shows standard time `t + L/15 - (lon - zm)/15 = t`). The numeral is `c(t)` rounded to the nearest whole hour (half rounds up) and written as in the numeral style; the subdivision label (hour line provenance label) gives `c(t)` to the minute as `civil clock hh:mm`. Positions are never changed by this rule: the straight lines stay apparent-time (or longitude-corrected) lines, and the civil analemmas keep their own branches (a summer branch one hour later). With daylight saving off, or on any other basis, numerals stay the apparent hour. Because the equation of time is not 0 on a given day, the watch differs from `c(t)` by the equation of time of that day (at most about 16 minutes): the numeral is the nearest hour for a mean Sun, and the analemmas are the exact reading. Checked in `packages/gnomonics/src/clockLabels.test.ts` against a bisection on the astronomy kernel's topocentric hour angle on a July date and the time zone provider.
- **Numerals** **[project choice]**. Text width is estimated as `0.6 x height` per character (Helvetica average advance of capitals and digits). A numeral box is centred on its position horizontally and runs from `0.2 h` below to `h` above it. A numeral must lie inside the outline inset by the border offset (plus the 0.3 mm border stroke) and at least `0.15 h` from every other numeral. It starts at the end of its hour line farthest from the centre and moves inward along the line until it fits; if no position on the line fits, all numerals shrink together in 5 percent steps down to 60 percent of the requested height; one that still does not fit is dropped and `RenderInfo.warnings` says so. `numerals.fold12` (default false) labels the hours 13 to 24 as 1 to 12 (`((h - 1) mod 12) + 1`).
- **Hour lines cut at the solstice curves** **[project choice, derived]**. With `lines.hours.hideOutsideSolstices` (optional, default false) an hour line of hour angle `H` is drawn only between the two solstice declination curves: the segment from `P(H, d_min)` to `P(H, d_max)`, `P` the nodus shadow above, `d_min` and `d_max` the declinations of 21 December and 21 June of the epoch year (the values the solstice declination lines use), restricted to the declinations where the Sun is above the horizon and `s'_z > 0`. The segment lies on the line the unclipped hour line lies on (the nodus shadow moves along the shadow of the style, or along the straight locus of a perpendicular gnomon or free nodus, as the declination varies); on a style with thickness the reading-edge line is the central line shifted by the edge offset of the thickness rule above, and so are its ends. The cut does not depend on the solstice lines being drawn. A line not lit for any declination stays undrawn, a line lit only outside the band (or cut to under 1e-6 mm) stays whole, and a line whose band part lies off the plate is not drawn. The extension of a style and the noon line of another place are not hour lines of the dial and are not cut. Numerals of a cut line: when the outer end of the line (farthest from the dial centre) is a solstice end, the numeral is placed just beyond it (gap 0.35 numeral heights from the end, then outward up to 3 heights and sideways up to 0.8 height, nearest free position first) with the same inside-the-border and no-overlap tests, and additionally not touching a drawn solstice curve; with no such position, or when the outer end is the plate edge or a lit limit, the placement rule below is unchanged.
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

## 10. Glossary (English, French, Spanish, Italian, German)

| English | Français | Español | Italiano | Deutsch |
|---|---|---|---|---|
| sundial | cadran solaire | reloj de sol | meridiana (orologio solare) | Sonnenuhr |
| gnomon | gnomon | gnomon | gnomone | Gnomon |
| style (polar style) | style (style polaire) | estilo (estilo polar) | stilo (stilo polare) | Polstab |
| nodus | nodus | nodo | nodo | Nodus |
| hour line | ligne horaire | línea horaria | linea oraria | Stundenlinie |
| declination line | ligne de déclinaison, arc diurne | línea (curva) de declinación | linea di declinazione (arco diurno) | Deklinationslinie (Datumslinie) |
| analemma | analemme | analema | analemma | Analemma |
| equation of time | équation du temps | ecuación del tiempo | equazione del tempo | Zeitgleichung |
| apparent solar time | temps solaire vrai | hora solar verdadera | tempo solare vero | wahre Ortszeit (wahre Sonnenzeit) |
| mean solar time | temps solaire moyen | hora solar media | tempo solare medio | mittlere Ortszeit |
| civil time, zone time | heure légale | hora legal (hora civil) | ora civile (ora legale solo per il cambio estivo) | Zonenzeit (bürgerliche Zeit) |
| longitude correction | correction de longitude | corrección de longitud | correzione di longitudine | Längenkorrektur |
| wall declination | déclinaison gnomonique du mur | declinación gnomónica del muro | declinazione gnomonica del muro | Wanddeklination |
| inclination, reclination | inclinaison, réclinaison | inclinación, reclinación | inclinazione, reclinazione | Neigung, Rücklage |
| dial centre | centre du cadran | centro del cuadrante | centro del quadrante | Mittelpunkt der Sonnenuhr |
| substyle line | sous-stylaire | línea subestilar | linea substilare | Substylarlinie |
| style height | hauteur du style | altura del estilo | altezza dello stilo | Höhe des Polstabs |
| noon line | méridienne | línea meridiana | linea meridiana | Mittagslinie |
| horizontal, vertical, equatorial, polar dial | cadran horizontal, vertical, équatorial, polaire | cuadrante horizontal, vertical, ecuatorial, polar | meridiana orizzontale, verticale, equatoriale, polare | Horizontale, Vertikale, Äquatorial-, Polare Sonnenuhr |
| Babylonian, Italian, unequal hours | heures babyloniennes, italiques, temporaires | horas babilónicas, italianas, desiguales (temporales) | ore babilonesi, italiche, temporarie | Babylonische, Italienische, Ungleiche (temporale) Stunden |
| true scale | échelle réelle | escala real (1:1) | scala reale (1:1) | Originalgröße (Maßstab 1:1) |
