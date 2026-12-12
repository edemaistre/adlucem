# Error budget of the astronomy and time kernel (`@gnomon/astro`)

Every error source is given in arcseconds on the sky and in seconds of dial time. Conversion: the Earth turns 15 arcseconds of hour angle per second of time, so an angular error of 1" in right ascension or hour angle reads as 1/15 s = 0.0667 s on a sundial. This is exact for hour-angle errors and an upper bound for a declination error, which moves nothing on the hour lines of a polar-style dial. Measured values come from `tools/validation` against JPL Horizons (DE441 for the Sun, retrieved 2026-12-12); reproduce them with `pnpm exec tsx tools/validation/scripts/gate1-report.ts`.

## 1. Summary table

| # | Source | Size (arcsec) | Dial time (s) | Status |
|---|---|---|---|---|
| 1 | Apparent place of the Sun, everything except time scales (VSOP87D truncation, frame, precession, nutation, aberration, sidereal-time model) | 0.52 max over 1800 to 2200 (RMS 0.17); 2.4 max over -1000 to +3000 | 0.035 and 0.16 | Measured, 20,000 and 4,000 instants |
| 2 | UT1 taken as UTC (leap-second era, 1972 to 2027) | up to 13.5 (0.9 s of rotation) | up to 0.9 | Bound by the definition of UTC. Without UT1-UTC as input the topocentric comparison reached 0.0031 degree (11") at non-polar sites, which is why the reference stores UT1-UTC |
| 3 | delta T model, effect on the Sun's position | 0.041 per second of delta T error | 0.0027 per second of delta T error | Analytic, section 3 |
| 4 | delta T model, effect on instants defined in TT (equinoxes, solstices, ingresses) | 0 for the position at a given TT; the event instant itself shifts 1 s per s of delta T error | 0.9 (1972 to 2027), 4.9 (2050), 61 (2200): equal to the delta T uncertainty | Section 3 |
| 5 | Polar motion (not modelled) | below 3.2 for latitude below 85 degrees; 5.5 at 85; 23 at 89; 270 at 89.9 | up to 0.4 below 85 degrees | Measured, section 4 |
| 6 | Parallax | 8.794 at most, modelled exactly | 0.59 | Modelled |
| 7 | Refraction | Refraction itself: 1,739 at the horizon, 580 at 5 degrees, 61 at 45 degrees (model values). Weather sensitivity at the horizon: 64 per 10 degrees C, 17 per 10 hPa | 116 s of rise or set shift at the horizon on the equator if refraction is ignored; weather sensitivity 4.2 s per 10 degrees C, 1.1 s per 10 hPa | Optional and off by default; not compared with Horizons, section 5 |
| 8 | Time-zone offsets | 0 for whole-minute rules; up to 450 (30 s of time) for pre-1900 local mean times with seconds | 0 for whole-minute rules; up to 30 for pre-1900 local mean times; the standard offset of 19 irregular zones can be off at some instants, typically by 3,600 (one hour) | Section 6 |
| 9 | Leap-cycle averaging of a dial line | up to 554 in declination at the equinoxes, 7 in June and December | up to 12.5 in EoT | Section 7 |
| 10 | Floating point | below 1e-3 | below 1e-4 | Analytic |

## 2. Apparent place of the Sun (row 1)

Method (see `packages/astro/src/sun.ts`): Earth heliocentric L, B, R from VSOP87 version D (Bretagnon and Francou 1988) evaluated at the retarded time t - R/c, which accounts for light time and aberration together; the Sun is the opposite direction; correction to the FK5 frame (Meeus chapter 32, -0.09033" in longitude); nutation in longitude from IAU 2000B (77 terms, as in ERFA nut00b); true obliquity from the IAU 2006 mean obliquity plus nutation in obliquity; rotation to the equator of date.

Truncation: the series are truncated by amplitude, `A * 3^k >= 2e-7 rad` for longitude and latitude (k is the power of T, 3 millennia is the half-width of the validated range) and `2e-6 AU` for the radius. This keeps 134 of 1080 longitude terms, 7 of 348 latitude terms and 21 of 997 radius terms (`packages/astro/src/data/vsop87d-earth.ts` header). The generator is `tools/validation/scripts/generate-data.ts`; the cutoff is one constant in it.

Measured against Horizons apparent RA and Dec ("a-app", TT input, so no delta T enters):

| Range | Instants | Max RA error | Max Dec error | Max separation | RMS separation |
|---|---|---|---|---|---|
| 1800 to 2200 | 20,000 random | 0.527" | 0.302" | 0.520" | 0.167" |
| -1000 to +3000 | 4,000 random | 2.383" | 1.520" | 2.315" | 0.648" |

With the finer cutoff `6e-8` (234 longitude terms) the 1800 to 2200 maximum was 0.28", so truncation accounts for about 0.25" of the 0.52". The remainder is the difference between VSOP87 (fitted to DE200) and DE441, the VSOP87 and IAU 2006 precession frames, the small terms below the finer cutoff, and the offset of 53 mas that Horizons documents between its equinox and the IAU 2006 one. The error grows towards the ends of the -1000 to +3000 range because of the polynomial precession and the linear fundamental arguments of the nutation series (ERFA documents 1 mas accuracy for 1995 to 2050 only). Both ranges meet the gate with a wide margin.

Dial time of row 1: 0.52" is 0.035 s, 2.4" is 0.16 s.

Aberration and light time are second-order accurate: the neglected terms are of order (v/c)^2 = 1e-8 rad = 0.002".

Equation of time. The kernel evaluates EoT = (12 h + GAST - alpha) - UT1 time of day. Against a reference built from Horizons (apparent RA of the geocentric Sun, local apparent sidereal time of a site on the Greenwich meridian, and the Horizons delta T and UT1 minus UTC), measured on 3,052 instants from 1800 to 2200: 0.032 s with identical time-scale inputs, 0.035 s end to end with the kernel delta T model for instants before 2026.9. The derivation is in the fixture header (`tools/validation/fixtures/sun-eot.json`). Horizons holds its delta T constant after its last leap second, so the end-to-end comparison stops at 2026.9; the identical-input comparison covers the whole range.

## 3. Time scales and delta T (rows 2 to 4)

Model (`packages/astro/src/deltat.ts`): the Instant is read as UT1. TT = UT1 + delta T.

- 1972 to 2027-06-28 (the expiry date of the embedded IANA `leap-seconds.list`): delta T = 32.184 s + (TAI - UTC). The error is |UT1 - UTC| <= 0.9 s by the rule that decides leap seconds. Measured against Horizons delta T (which uses published Earth-orientation data): at most 0.78 s over 1972 to 2026.9.
- Before 1972: the polynomial expressions of Espenak and Meeus (NASA, `https://eclipse.gsfc.nasa.gov/SEhelp/deltatpoly2004.html`, stored in `tools/validation/raw/`), valid -1999 to +3000 and extended by the same parabola outside.
- After the table expiry: the Espenak and Meeus expression shifted by a constant so that it joins the last tabulated value. No data validate this part.

Stated uncertainty (`deltaTUncertaintySeconds`). It is an envelope. Before 2027 a test (`tools/validation/src/deltat.gate.test.ts`) requires it to cover the difference to the Horizons delta T at every one of 2,191 samples. Measured maximum differences: 0.78 s (1972 to 2027), 0.69 s (1955 to 1972), 1.16 s (1900 to 1955), 4.9 s (1800 to 1900), 4.9 s (1700 to 1800), 14.7 s (1600 to 1700), about 195 s (1000 to 1600, where the two published models differ most), 101 s (500 to 1000), 185 s (0 to 500), 175 s (-500 to 0), 248 s (-1000 to -500).

| Epoch | Stated uncertainty (s) | Effect on apparent solar time (s), 0.0027 per s | Effect on an equinox or solstice instant (s) |
|---|---|---|---|
| 1972 to 2027 | 0.9 | 0.0024 | 0.9 |
| 1900 to 1955 | 3 | 0.008 | 3 |
| 1800 to 1900 | 6 | 0.016 | 6 |
| 2050 | 4.9 | 0.013 | 4.9 |
| 2100 | 17 | 0.046 | 17 |
| 2200 | 61 | 0.17 | 61 |
| 3000 | 1,349 | 3.6 | 1,349 |
| 1000 | 300 | 0.8 | 300 |
| 0 | 1,004 | 2.7 | 1,004 |
| -1000 | about 2,390 | 6.5 | about 2,390 |

Values from 2028 are an extrapolation estimate: 1.5 s + 0.12 s per year + 0.0013 s per year squared, counted from 2027. Nothing validates them, and they are not a statistical bound.

Why 0.0027 s per second. A delta T error moves the TT at which the Sun is evaluated. The Sun's right ascension changes by about 0.041" per second of TT, which is 0.0027 s of time. Because the Instant is read as UT1, the Earth orientation does not depend on delta T. Positions, hour angles and the equation of time therefore lean on delta T only through this small factor. Instants defined in TT (equinoxes, solstices, zodiac ingresses) move one for one with the error, and are returned as Instants in UT1, so their uncertainty is the delta T uncertainty.

UT1 taken as UTC (row 2). In the leap-second era the clock reading differs from true UT1 by up to 0.9 s. The kernel has no Earth-orientation data, so apparent solar time at a given UTC instant is off by that amount, which is 13.5" of hour angle. Over 2000 to 2100 and beyond 2027, the difference between UTC and UT1 depends on future leap seconds, which nobody can predict: a clock read in UTC and a dial read in UT1 drift apart by about 1 s every few years until a leap second is inserted.

## 4. Polar motion and high latitudes (row 5)

The kernel's local vertical is the ellipsoid normal for the given latitude and longitude in an Earth-fixed frame, with no polar motion (the angle between the rotation axis and the geodetic pole, a few tenths of an arcsecond). Horizons includes it. Elsewhere on Earth this shifts the Sun's direction by that fraction of an arcsecond. Within a few degrees of a pole the local east and north axes turn rapidly with longitude, so the same shift appears as an azimuth error that grows with 1/cos(latitude). Measured maximum separation from Horizons, identical time inputs including Horizons UT1 minus UTC:

| Latitude band | Samples | Max separation (degree) | (arcsec) |
|---|---|---|---|
| below 85 | 3,700 | 0.00089 | 3.2 |
| 85 to 88 | 300 | 0.00153 | 5.5 |
| 88 to 89.5 | 300 | 0.00631 | 22.7 |
| 89.5 to 90 | 300 | 0.07485 | 269 |

This is the cause of the PARTIAL verdict on G1.3: the 0.005 degree limit holds for latitudes below 88 degrees and is exceeded in the polar caps. The attribution to polar motion is an inference from the 1/cos(latitude) growth and the size, not a measured decomposition, because the kernel carries no Earth-orientation parameters. Feeding IERS polar-motion values would be the way to test it.

## 5. Refraction, rise and set (row 7)

Refraction is optional and off by default. `refractionRad` implements Saemundsson's formula (Meeus 16.4) for a true altitude, with a linear taper to zero between -1 and -2 degrees so that the function is continuous. Values from the kernel at 1010 hPa and 10 degrees C: 1,739" at 0 degrees, 580" at 5, 221" at 15, 61" at 45, 1" at 89. Lowering the pressure by 10 hPa changes the value by -17" at the horizon and -0.6" at 45 degrees; lowering the temperature by 10 degrees C changes it by +64" and +2.2". These are the model's own sensitivities, not a comparison with measured refraction: the model is not compared with Horizons (whose comparison here is airless) or with observations, and real refraction near the horizon also depends on the local temperature profile and the horizon itself. The standard rise and set threshold of -50 arcminutes uses the almanac values of 34 arcminutes of refraction (for the apparent horizon) and 16 of semi-diameter instead of calling this function.

Sensitivity of rise and set to altitude errors: the Sun's altitude changes at 15" per second times cos(latitude) times |sin(azimuth)| at the horizon, so 1 arcminute of altitude error moves a rise or set by about 4 s at the equator and 8 s at 60 degrees latitude (the Sun climbs at about half that rate there).

Convention. Rise and set are the instants at which the altitude of the Sun's centre crosses a threshold. The default threshold is -50 arcminutes applied to the airless geometric altitude (34 arcminutes of refraction at the horizon plus 16 arcminutes of semi-diameter), the almanac convention. The measured comparison uses the same threshold on the Horizons airless apparent elevation, so refraction and semi-diameter cancel out of the check by construction. Thresholds 0 and -50 arcminutes, 144 crossings (72 rises and sets at 36 sites with latitudes from -60 to +60 degrees, each against two thresholds): maximum difference 0.062 s (limit 10 s). The root finder stops at 1 ms. The Horizons elevations are sampled every 30 s over a 30 minute window and interpolated linearly around the crossing, so the reference crossing has an interpolation error of the order of a few hundredths of a second; the 0.062 s maximum includes it.

Twilights use thresholds -6, -12 and -18 degrees on the airless altitude. Solstices, equinoxes and ingresses use the apparent ecliptic longitude of date (true equinox, with nutation and aberration); Horizons ecliptic longitude at the kernel's instants differs from 0, 90, 180 and 270 degrees by at most 0.26", which is 6.3 s of time (44 events, 1990 to 2040).

## 6. Time zones (row 8)

`createIntlTimeZoneProvider` reads offsets from the host's ECMA-402 data. Validation against Python `zoneinfo` (an independent copy of tzdata): 55 zones, 22,360 instants from 1970 to 2037, including instants around the DST and standard-time transitions of each zone (up to 136 transitions in a zone) (`tools/validation/src/timezone.gate.test.ts`). The UTC offset is identical in every case except two zones whose tzdata content differs between the two copies (Africa/Casablanca after 2018, Asia/Tehran in 1979). The standard offset is identical for every zone with regular daylight saving. The remaining zones (19, listed in the test) differ on up to 27 percent of samples because the rule "smaller of the January and July offsets" does not describe permanent changes of standard time, negative daylight saving (Ireland) or double summer time (Moscow, Kaliningrad). Offsets are rounded to whole minutes: historical local mean times with seconds are off by up to 30 s. Instants before 1800 return the offset of 1800-01-01.

## 7. Leap-cycle averaging (row 9)

A dial line drawn for one date uses declination and equation of time that change from year to year of the four-year cycle, because 12:00 UTC falls at a different point of the tropical year each time. `declinationAndEotForDate(..., 'leapCycleMean')` returns the mean of four consecutive years and `leapCycleDrift` returns the spread. For the cycle 2025 to 2028 at 12:00 UTC:

| Date | Declination spread (arcsec) | Max deviation from mean | EoT spread (s) | Max deviation from mean |
|---|---|---|---|---|
| 21 March | 1,075 | 554 | 14.2 | 7.4 |
| 21 June | 10 | 7 | 9.3 | 4.9 |
| 23 September | 1,068 | 543 | 15.3 | 8.3 |
| 21 December | 9 | 6 | 24.5 | 12.5 |
| 10 February | 845 | 424 | 1.1 | 0.6 |
| 3 November | 845 | 430 | 0.8 | 0.4 |

The mean removes the drift inside the cycle and leaves half the spread as the worst error in any single year. A dial that must be right to better than that interval needs the instant of use, not the date.

## 8. Validated range and finite behaviour

Accuracy is validated for the years -1000 to +3000 (`ASTRO_VALIDATED_FROM_YEAR`, `ASTRO_VALIDATED_TO_YEAR`). Outside it every function still returns finite values: the ephemeris epoch is clamped to 100 Julian centuries either side of J2000.0 (years -8000 to +12000), because the series are polynomial in T and diverge far beyond their fit (the radius turns negative near +-100,000 years). The sidereal time and the delta T model are not clamped. Results outside the validated range carry no accuracy statement, and the equation of time there inherits a delta T error of thousands of seconds.

## 9. What the Gate 1 tests do not cover

- Earth-orientation parameters (UT1 minus UTC, polar motion) are used in the tests as inputs from Horizons. The kernel has no such data.
- The NREL SPA worked example was not used: the NREL server was not reachable from the run environment. The secondary oracle is the `astronomy-engine` package at about 1 arcminute.
- Refraction is not validated against an independent source.
- Mutation testing is deferred by the overnight order.
