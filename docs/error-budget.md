# Error budget of the astronomy and time kernel (`@adlucem/astro`)

Every error source is given in arcseconds on the sky and in seconds of dial time. Conversion: the Earth turns 15 arcseconds of hour angle per second of time, so an angular error of 1" in right ascension or hour angle reads as 1/15 s = 0.0667 s on a sundial. This is exact for hour-angle errors and an upper bound for a declination error, which moves nothing on the hour lines of a polar-style dial. Measured values come from `tools/validation` against JPL Horizons (DE441 for the Sun, retrieved 2026-12-12); reproduce them with `pnpm exec tsx tools/validation/scripts/gate1-report.ts`. Earth orientation comes from the IERS EOP 20 C04 series (`docs/licences-data.md`). Revised 2026-12-13 (hardening of Gate 1).

## 1. Summary table

| # | Source | Size (arcsec) | Dial time (s) | Status |
|---|---|---|---|---|
| 1 | Apparent place of the Sun, everything except time scales (VSOP87D truncation, frame, precession, nutation, aberration, sidereal-time model) | 0.52 max over 1800 to 2200 (RMS 0.17); 2.4 max over -1000 to +3000 | 0.035 and 0.16 | Measured, 20,000 and 4,000 instants |
| 2 | UT1 - UTC (IERS EOP 20 C04 from 1972, interpolated; 0 before 1972; extrapolated after 2026-11-09) | 0.042 inside the data (largest difference to the Horizons UT1 - UTC 2.8 ms; interpolation 1.4 ms). 2.2 for 1962 to 1972 (0.147 s measured, UT1 - UTC taken as 0). After the data: 0.75 at 30 days, 4.7 at 1 year, 27 at 4 years (stated bounds, hindcast) | 0.0028 inside the data; up to 0.15 for 1962 to 1972; 0.05 at 30 days, 0.31 at 1 year, 1.8 at 4 years after the data | Measured against Horizons and by hindcast, section 3. Before 2026-12-13 the kernel took UT1 as UTC: up to 13.5" (0.9 s) |
| 3 | delta T model, effect on the Sun's position | 0.041 per second of delta T error | 0.0027 per second of delta T error | Analytic, section 3 |
| 4 | delta T model, effect on instants defined in TT (equinoxes, solstices, ingresses) | 0 for the position at a given TT; the event instant itself shifts 1 s per s of delta T error | 0.005 inside the data, 0.31 one year after it, 4.9 (2050), 61 (2200): equal to the delta T uncertainty (before 1972 the model error, 1.2 s in 1900 to 1962) | Section 3 |
| 5 | Polar motion (IERS C04 applied, astronomical north) | 0.83 (0.00023 degree) at latitude up to 89.5; 3.2 at 89.5 to 89.9; 15 at 89.9 to 89.98 (1972 on); 140 within 0.02 degree of a pole. Cause of the remainder: IERS C04 and the Horizons EOP differ by up to 0.03 in pole position. Not applied (model off): 0.00089 degree (3.2) below 85, 0.095 degree (342) at 89.92 | 0.055 up to 89.5 degrees; 1 at 89.9 to 89.98 | Measured against Horizons, section 4 |
| 6 | Parallax | 8.794 at most, modelled exactly | 0.59 | Modelled |
| 7 | Refraction | Model against Horizons REFRACTED minus AIRLESS: 0.116 at every one of 238 instants (altitude 0.17 to 59.4 degrees; the difference is constant to 6e-6). Refraction itself: 1,739 at the horizon, 580 at 5 degrees, 61 at 45 degrees (model values). Weather sensitivity at the horizon: 64 per 10 degrees C, 17 per 10 hPa | 0.008 s of rise or set shift for the 0.116 (equator, horizon); 116 s of rise or set shift at the horizon on the equator if refraction is ignored; weather sensitivity 4.2 s per 10 degrees C, 1.1 s per 10 hPa | Optional and off by default; compared with Horizons (standard atmosphere), not with real weather, section 5 |
| 8 | Time-zone offsets | 0 for whole-minute rules; up to 450 (30 s of time) for pre-1900 local mean times with seconds | 0 for whole-minute rules; up to 30 for pre-1900 local mean times; the standard offset of 20 irregular zones can be off at some instants, typically by 3,600 (one hour) | Section 6 |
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

## 3. Time scales, UT1 and delta T (rows 2 to 4)

Model (`packages/astro/src/deltat.ts`, `eop.ts`): the Instant is UTC. UT1 = UTC + (UT1 - UTC). TT = UT1 + delta T. Since 2026-12-13 UT1 - UTC is data, not an assumption.

- **UT1 - UTC (row 2).** Source: IERS EOP 20 C04 series, daily values from 1962-01-01 to 2026-11-12, retrieved 2026-12-12 from the Paris Observatory EOP Product Center (`https://hpiers.obspm.fr/iers/eop/eopc04/eopc04.1962-now`; the IERS Data Centre address `datacenter.iers.org` was not reachable from the run environment; licence terms are not stated in the file, see `docs/licences-data.md`). `packages/astro/src/data/eop-data.ts` stores UT1 - TAI (which has no jump at leap seconds) every 4 days as second differences, 22.5 kB gzipped (limit 25 kB; every 4 days at 5e-5 s resolution was the finest grid that fits). The exact leap-second table is added back, so UT1 - UTC steps by +1 s at each leap second. Linear interpolation. Used from 1972-01-01. Measured in `tools/validation/src/eop.gate.test.ts`: interpolation error against the full daily series at 20,037 days from 1972: at most 1.4 ms, RMS 0.19 ms, 99th percentile 0.5 ms; difference to the Horizons UT1 - UTC (its own EOP file) at 3,363 instants: at most 2.8 ms, 99th percentile 1.9 ms. Stated uncertainty 0.005 s inside the data. Before 1972 UT1 - UTC is taken as 0 (the Instant is then read as UT1): the difference to Horizons over 1962 to 1972 is at most 0.147 s, stated 0.15 s; before 1962 it is the delta T model error.
- **After the last sample (2026-11-09).** UT1 - TAI is extrapolated with the secant of the previous 364 days and UT1 - UTC is clamped to +-0.9 s. Hindcast over the series itself (cut dates every 30 days from 1973, 8,047 predictions at 13 horizons): largest error 0.007 s at 5 days, 0.039 at 30, 0.106 at 90, 0.151 at 180, 0.274 at 365, 0.591 at 730, 0.966 at 1,095 days. The stated envelope (`ut1MinusUtcExtrapolationUncertaintySeconds`: 0.005 at 0, 0.05 at 30, 0.12 at 90, 0.17 at 180, 0.31 at 365, 0.66 at 730, 1.1 at 1,095, 1.8 at 1,460 days and beyond) covers every hindcast error. The 364-day secant was chosen after comparing windows of 90, 180, 364 and 730 days; it was not the best at every horizon. A leap second inserted after the data is not known to the kernel, so the stated 1.8 s cap is the bound by the definition of UTC.
- **1972 to 2027-06-28 (expiry of the embedded IANA `leap-seconds.list`).** TT = UTC + 32.184 s + (TAI - UTC) exactly, so delta T = 32.184 + (TAI - UTC) - (UT1 - UTC). It is continuous across leap seconds (TT - UTC and UT1 - UTC both step by 1 s). Measured against Horizons delta T (TDB-UT minus its UT1 - UTC; its neglect of TDB-TT, up to 1.7 ms, is part of the difference): at most 3.3 ms over 1972 to 2026.9 (median 1.2 ms), against 0.78 s before the data was used.
- Before 1972: the polynomial expressions of Espenak and Meeus (NASA, `https://eclipse.gsfc.nasa.gov/SEhelp/deltatpoly2004.html`, stored in `tools/validation/raw/`), valid -1999 to +3000 and extended by the same parabola outside.
- After the table expiry: the Espenak and Meeus expression shifted by a constant so that it joins the last tabulated value. No data validate this part.

Stated uncertainty (`deltaTUncertaintySeconds`). It is an envelope. Before 2027 a test (`tools/validation/src/deltat.gate.test.ts`) requires it to cover the difference to the Horizons delta T at every one of 2,191 calibration samples (seed 777) and, since the hardening, at 400 further samples (seed 5150, never used to set the envelope: 200 uniform in -1000 to 1799 and 200 uniform in 1800 to 2026-10-25). Out of sample coverage: 400 of 400, largest ratio of difference to stated uncertainty 0.81 (year 1820.14: 4.85 s measured against 6 s stated), so the envelope did not have to be widened. By epoch (out of sample, largest difference and number of samples): -1000 to 0: 245 s (73); 0 to 1000: 185 s (79); 1000 to 1600: 195 s (37); 1600 to 1800: 13.0 s (11); 1800 to 1900: 4.85 s (80); 1900 to 1962: 1.16 s (60); 1962 to 1972: 0.056 s (7); 1972 to 2027: 0.0026 s (53). Calibration maxima (seed 777): 0.0033 s (1972 to 2027), 0.092 s (1962 to 1972), 1.16 s (1900 to 1962), 4.9 s (1800 to 1900), 4.9 s (1700 to 1800), 14.7 s (1600 to 1700), about 195 s (1000 to 1600, where the two published models differ most), 101 s (500 to 1000), 185 s (0 to 500), 175 s (-500 to 0), 248 s (-1000 to -500). The 1600 to 1800 band holds 11 out of sample samples, which is too few to say more than that none exceeded the envelope.

| Epoch | Stated uncertainty (s) | Effect on apparent solar time (s), 0.0027 per s | Effect on an equinox or solstice instant (s) |
|---|---|---|---|
| 1972 to 2026-11-09 (EOP data) | 0.005 | 0.00001 | 0.005 |
| 2026-11-09 to 2027-06-28 | 0.005 rising to 0.21 | 0.0006 | 0.21 |
| 1962 to 1972 | 0.15 | 0.0004 | 0.15 |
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

Why 0.0027 s per second. A delta T error moves the TT at which the Sun is evaluated. The Sun's right ascension changes by about 0.041" per second of TT, which is 0.0027 s of time. Because the Earth orientation is computed from UT1 (UTC plus UT1 - UTC), it does not depend on delta T. Positions, hour angles and the equation of time therefore lean on delta T only through this small factor. Instants defined in TT (equinoxes, solstices, zodiac ingresses) move one for one with the error, and are returned as UTC Instants, so their uncertainty is the delta T uncertainty.

UT1 - UTC (row 2). Inside the data the kernel carries the Earth rotation to 3 ms, which is 0.042" of hour angle. Beyond 2026-11-09 a clock read in UTC and a dial read in UT1 drift apart by up to the stated growth until the next leap second: nobody can predict it, and the extrapolation is the kernel's best estimate. The Instant is UTC, as a clock gives it; before the change the kernel treated it as UT1, which for instants between 1972 and 2027 moved results by the UT1 - UTC of that instant, at most 0.9 s of dial time.

## 4. Polar motion and high latitudes (row 5)

Since 2026-12-13 the kernel applies the IERS polar motion (x, y of the rotation pole in the Earth-fixed frame, from the same C04 file; before 1962 0, after 2026-11-09 the last value is held: hindcast error at most 0.56" over 3 years against 0.60" for zero, 0.14" at 30 days against 0.60"). The transform is the IERS Conventions 2010 matrix W = R2(xp) R1(yp). Azimuth and hour angle are referred to the astronomical north: the horizontal direction towards the rotation pole (the Celestial Intermediate Pole), projected on the horizon of the geodetic vertical. That is the north Horizons uses, and it differs from the geodetic north (the direction of the ellipsoid pole) by up to 0.7" divided by cos(latitude).

The first attempt rotated only the vertical, which moves the Sun by 0.3" and left the polar errors unchanged: the polar-cap error of Gate 1 was not a vertical offset but the north direction. Only with the astronomical north and the sign of the matrix of the Conventions did the errors fall. Measured maximum separation from Horizons (airless azimuth and elevation, identical time inputs including Horizons UT1 - UTC, the kernel's own polar motion), on two fixtures: `sun-topocentric.json` (46 sites, 1900 to 2100) and `sun-topocentric-polar.json` (48 sites with |latitude| of 80 degrees or more, 70 instants each, seed 8128: 50 inside the EOP data, 20 outside):

| Instants | |latitude| band (degree) | Samples | Max separation (degree) | (arcsec) |
|---|---|---|---|---|
| inside the data, 1972 to 2026.8 | 0 to 85 | 1,706 | 0.00023 | 0.8 |
| inside the data, 1972 to 2026.8 | 85 to 88 | 467 | 0.00018 | 0.6 |
| inside the data, 1972 to 2026.8 | 88 to 89 | 386 | 0.00032 | 1.2 |
| inside the data, 1972 to 2026.8 | 89 to 89.5 | 204 | 0.00050 | 1.8 |
| inside the data, 1972 to 2026.8 | 89.5 to 89.9 | 195 | 0.00090 | 3.2 |
| inside the data, 1972 to 2026.8 | 89.9 to 89.98 | 185 | 0.00421 | 15.2 |
| inside the data, 1972 to 2026.8 | 89.98 to 89.999 | 86 | 0.03847 | 138 |
| inside the data, 1962 to 1972 | 89.9 to 89.98 | 30 | 0.00532 | 19 |
| inside the data, 1962 to 1972 | 89.98 to 89.999 | 14 | 0.04334 | 156 |
| outside the data (1900 to 1961, 2027-04 on) | 0 to 85 | 2,812 | 0.00061 | 2.2 |
| outside the data | 85 to 88 | 379 | 0.00159 | 5.7 |
| outside the data | 88 to 89 | 304 | 0.00226 | 8.1 |
| outside the data | 89 to 89.5 | 144 | 0.00488 | 17.6 |
| outside the data | 89.5 to 89.9 | 145 | 0.00789 | 28 |
| outside the data | 89.9 to 89.98 | 195 | 0.04688 | 169 |
| outside the data | 89.98 to 89.999 | 40 | 0.34254 | 1,233 |

Before this change (polar motion not modelled, the earlier gate result): 0.00089 degree below 85, 0.0015 at 85 to 88, 0.0063 at 88 to 89.5, 0.075 above 89.5 (0.095 degree at latitude 89.92 in the new fixture). The 0.005 degree limit of Gate 1 now holds: for every latitude below 88 degrees at all instants 1900 to 2100 (5,750 samples, largest 0.0016 degree); for every latitude below 89.9 inside the EOP data (3,486 samples, largest 0.0011 degree); for 89.9 to 89.98 degrees from 1972 (185 samples, largest 0.0042 degree); and for latitudes below 89 degrees outside the data (3,495 samples, largest 0.0023 degree). Elevation agrees within 0.0002 degree (0.7") for every latitude including the poles.

What remains. Within 0.02 degree of a pole (2.2 km) the 0.005 degree limit is not met: 0.038 degree inside the data at 89.99 degrees, 0.34 degree outside it. At exactly 90 degrees azimuth is set only by the pole offset and differs from Horizons by degrees (largest 61 degrees over 280 samples within 0.02 degree of a pole, all azimuth, none in elevation). Reason: near a pole azimuth error equals the error in pole position divided by cos(latitude); 0.005 degree at 89.99 degrees is 3 mas of pole position, and the IERS C04 series and the EOP file inside Horizons (not C04: its header says `eop.261211.p270309`) differ by 3 to 30 mas (rms 7.8 mas over the samples, 14 mas in 1962 to 1972, 5.6 mas from 2000), so no data of one series can reproduce the azimuth of the other there. This is a property of the comparison, not a defect that more kernel work can remove; a sundial at 89.99 degrees has no meaningful azimuth. The test `topocentric ... within 0.02 degree of a pole` keeps this exclusion visible: it requires the elevation to agree and the azimuth difference to exceed 0.005 and stay within 0.06 degree inside the data, so that if the exclusion disappears the test says so.

Outside the data the pole offset is held or taken as zero: the pole stays within 0.7" of the origin, which gives the outside figures (0.0079 degree at 89.5 to 89.9).

## 5. Refraction, rise and set (row 7)

Refraction is optional and off by default. `refractionRad` implements Saemundsson's formula (Meeus 16.4) for a true altitude, with a linear taper to zero between -1 and -2 degrees so that the function is continuous. Values from the kernel at 1010 hPa and 10 degrees C: 1,739" at 0 degrees, 580" at 5, 221" at 15, 61" at 45, 1" at 89. Lowering the pressure by 10 hPa changes the value by -17" at the horizon and -0.6" at 45 degrees; lowering the temperature by 10 degrees C changes it by +64" and +2.2". These are the model's own sensitivities.

Comparison with Horizons (since 2026-12-13, `refractionStats` in `tools/validation/src/gate1-stats.ts`, fixture `sun-refraction.json`, seed 6021, retrieved 2026-12-12): Horizons computes the Sun's azimuth and elevation both airless (`APPARENT='AIRLESS'`) and refracted (`APPARENT='REFRACTED'`, "Earth refraction model" in its header, no pressure or temperature input, so a standard atmosphere). The Horizons refraction is the difference of the two elevations. 238 instants at 30 sites, at most one per 7.5 degree altitude band from 0 to 60 degrees (altitudes 0.17 to 59.4 degrees, Horizons refraction 1,653" at the horizon down to 47"), compared with `refractionRad` at the Horizons airless elevation and the defaults (1010 hPa, 10 degrees C): the kernel is smaller than Horizons by 0.1157" at every instant (largest absolute difference 0.1157", mean -0.1157", spread between largest and smallest difference 6e-6"). So the two refraction curves have the same shape to 6e-6" over a range of 1,600", which is what one expects if Horizons evaluates the same formula at a standard atmosphere of 1010 hPa and 10 degrees C; that identification is an inference, since Horizons does not publish the formula. The constant 0.116" offset is not explained and is far below anything a dial resolves: 0.008 s of rise or set at the horizon on the equator. The gate test requires the largest difference to be at most 0.2" (the measured 0.116" with a margin of 1.7) and the spread at most 0.001". This is a check of the implementation against the JPL model. It says nothing about the real atmosphere, whose refraction near the horizon depends on the local temperature profile and the horizon itself, and it covers altitudes 0 to 60 degrees only. The standard rise and set threshold of -50 arcminutes uses the almanac values of 34 arcminutes of refraction (for the apparent horizon) and 16 of semi-diameter instead of calling this function.

Sensitivity of rise and set to altitude errors: the Sun's altitude changes at 15" per second times cos(latitude) times |sin(azimuth)| at the horizon, so 1 arcminute of altitude error moves a rise or set by about 4 s at the equator and 8 s at 60 degrees latitude (the Sun climbs at about half that rate there).

Convention. Rise and set are the instants at which the altitude of the Sun's centre crosses a threshold. The default threshold is -50 arcminutes applied to the airless geometric altitude (34 arcminutes of refraction at the horizon plus 16 arcminutes of semi-diameter), the almanac convention. The measured comparison uses the same threshold on the Horizons airless apparent elevation, so refraction and semi-diameter cancel out of the check by construction. Thresholds 0 and -50 arcminutes, 144 crossings (72 rises and sets at 36 sites with latitudes from -60 to +60 degrees, each against two thresholds): maximum difference 0.062 s (limit 10 s). The root finder stops at 1 ms. The Horizons elevations are sampled every 30 s over a 30 minute window and interpolated linearly around the crossing, so the reference crossing has an interpolation error of the order of a few hundredths of a second; the 0.062 s maximum includes it.

Twilights use thresholds -6, -12 and -18 degrees on the airless altitude. Solstices, equinoxes and ingresses use the apparent ecliptic longitude of date (true equinox, with nutation and aberration); Horizons ecliptic longitude at the kernel's instants differs from 0, 90, 180 and 270 degrees by at most 0.26", which is 6.3 s of time (44 events, 1990 to 2040).

## 6. Time zones (row 8)

`createIntlTimeZoneProvider` reads offsets from the host's ECMA-402 data. Validation against Python `zoneinfo` (an independent copy of tzdata): two random samples, seeds 20261212 and 7340919 (`tools/validation/scripts/tz_fixture.py`, the second one drawn after the first had set the allowances), each of 56 zones and 22,360 instants from 1970 to 2037, including instants around the DST and standard-time transitions of each zone (up to 136 transitions in a zone) (`tools/validation/src/timezone.gate.test.ts`). The UTC offset is identical in every case except two zones whose tzdata content differs between the two copies: Africa/Casablanca (34 and 46 of 560 sampled instants; allowance 50, before 60) and Asia/Tehran (3 of 595 in both; allowance 5). The standard offset is identical for every zone with regular daylight saving. The second sample found a 20th zone with a wrong standard offset in one instant, America/Anchorage (one of 475 sampled instants, in 1983-11, a permanent change of standard time). The irregular zones (19 from the first sample, 20 with the second, listed in `packages/astro/README.md`) differ on at most 29 percent of samples for Africa/Casablanca (27 and 29) and at most 6.6 percent for the other 18 (Europe/Moscow 4.8 and 6.6, Asia/Colombo 4.5 in both) because the rule "smaller of the January and July offsets" does not describe permanent changes of standard time, negative daylight saving (Ireland, Morocco) or double summer time (Moscow, Kaliningrad). Allowances in the test: 30 percent for Casablanca, 8 percent for the others (before 30 percent for all). Intl exposes no DST amount, so no principled rule gives the tzdata standard offset in these cases: three alternatives that look at the offsets six months before and after the instant were measured on both samples (598 wrong of 44,720 for the current rule; 6,536, 7,125 and 7,309 for the alternatives), and the current rule and its bound are kept. Offsets are rounded to whole minutes: historical local mean times with seconds are off by up to 30 s. Instants before 1800 return the offset of 1800-01-01.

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

- Within 0.02 degree of a pole the azimuth is not reproduced to 0.005 degree (section 4). Elevation is.
- The Horizons comparison uses the Horizons own EOP file for its time inputs. The kernel's UT1 - UTC and polar motion come from the IERS C04 file. The two agree to 2.8 ms and 3 to 30 mas; the comparison with the IERS file itself is the interpolation test of section 3.
- After 2026-11-09 UT1 - UTC and polar motion are predictions. The stated envelope comes from a hindcast of the series itself, not from a prediction product (IERS Bulletin A was not used).
- The NREL SPA worked example was not used: the NREL server was not reachable from the run environment. The secondary oracle is the `astronomy-engine` package at about 1 arcminute.
- Refraction is compared with Horizons (standard atmosphere, 0 to 60 degrees altitude), not with observations or other weather, and not above 60 degrees.
- The delta T model has no check against historical observations (eclipse timings) before 1962; Horizons is the reference.
- Mutation testing is deferred by the overnight order.
- Coverage of `packages/astro/src`: `pnpm cov:kernel` (limits 95 percent lines, 90 percent branches; measured 100 and 98.2 percent).
