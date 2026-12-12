# @gnomon/astro

Astronomy and time kernel for the Gnomon sundial suite. Pure TypeScript: no clock, no randomness, no host APIs. Time is always an argument. Frames and signs are fixed in `docs/conventions.md`. Accuracy and error sources are in `docs/error-budget.md`; the validation against JPL Horizons is in `docs/gates/GATE-1.md`.

## Units

| Quantity | Unit |
|---|---|
| Angles (latitude, longitude, azimuth, altitude, hour angle, right ascension, declination, ecliptic angles) | radians |
| `Instant` | milliseconds since 1970-01-01T00:00:00 on the UTC scale, read as UT1 (see Time model) |
| `jd`, `jdUt1`, `jdTt` | Julian Date, days |
| Equation of time | seconds, apparent minus mean solar time |
| delta T, uncertainty | seconds |
| Distance | astronomical units (AU) unless the name says `Km` |
| Height | metres |
| Longitude | east positive. Azimuth is from North clockwise. ENU frame: x East, y North, z Up. Hour angle is zero at culmination and positive westward. |

## Time model

The `Instant` is read as UT1. TT = UT1 + delta T. Inside the leap-second era (1972 to 2027-06-28, the expiry of the embedded IANA table) delta T = 32.184 s + (TAI - UTC), which assumes UT1 equals UTC to 0.9 s. Before 1972 and after the table the Espenak and Meeus polynomials are used. `deltaTUncertaintySeconds` states the envelope. Any function that takes `deltaT` or `deltaTSeconds` lets the caller override the model.

Accuracy is validated for the years -1000 to +3000. Results outside that range are finite and carry no accuracy statement (ephemeris epoch clamped to years -8000 to +12000).

## Public API

### Frozen signatures (original contract, accurate bodies)
- `wrapPi(x)`: wrap to (-pi, pi].
- `greenwichSiderealTimeRad(t)`: mean sidereal time at Greenwich.
- `sunHourAngleRad(t, longitudeRad)`: apparent hour angle of the Sun.
- `equationOfTimeSeconds(t)`: equation of time.
- `sunDirectionEnu(t, latitudeRad, longitudeRad)`: unit vector to the geocentric apparent Sun in ENU. No parallax or refraction; use `sunTopocentric` for those.
- `sunDirectionFromHourAngle(latitudeRad, declinationRad, hourAngleRad)`: ENU unit vector.
- `declinationAndEotForDate(year, month, day, mode)`: declination and EoT at 12:00 UTC, or the four-year mean (`'leapCycleMean'`).
- `leapCycleDrift(year, month, day)`: spread and maximum deviation of declination and EoT over a four-year cycle.
- `createIntlTimeZoneProvider()`: offsets from the host ECMA-402 data. `utcOffsetMinutes(timeZone, t)` and `standardOffsetMinutes(timeZone, t)`. Instants before 1800 use the offset of 1800-01-01. Throws `RangeError` for non-finite input.
- `sunLowPrecision(t)`: the original low-precision Sun, kept as a coarse oracle.
- `julianDayUtc`, `julianCenturiesFromInstant`.

### Calendar
`calendarToJd`, `jdToCalendar`, `isLeapYear`, `daysInMonth`, `instantFromGregorian`, `gregorianFromInstant`, `GREGORIAN_REFORM_JD`. Gregorian, Julian or automatic switch at the 1582 reform (Meeus chapter 7).

### Time scales
`taiMinusUtcSeconds` (null outside the leap era), `decimalYear`, `deltaTEspenakMeeus`, `deltaTSeconds`, `deltaTUncertaintySeconds`, `instantToJdUt1`, `instantToJdTt`, `jdTtToInstant`, `TT_MINUS_TAI_SECONDS`, `LEAP_ERA_START_INSTANT`, `LEAP_TABLE_EXPIRY_INSTANT`.

### Sun
- `sunApparent(t, deltaT?)` and `sunApparentTt(jdTt)`: apparent geocentric right ascension, declination, ecliptic longitude and latitude, distance, true obliquity, nutation in longitude (true equator and equinox of date).
- `greenwichMeanSiderealTimeRad(jdUt1)`, `greenwichApparentSiderealTimeRad(jdUt1, jdTt)`.
- `equationOfTimeAt(t, deltaT?)`, `equationOfTimeFromJd(jdUt1, jdTt)`.
- `sunTopocentric(t, latitudeRad, longitudeRad, opts?)` and `sunTopocentricFromJd`: azimuth, altitude, hour angle, declination, parallax, distance. Options: `heightM`, `refraction` (off by default), `deltaTSeconds`.
- `refractionRad(trueAltitudeRad, opts?)`: Saemundsson, non-negative, tapering to zero between -1 and -2 degrees.
- `sunAngularRadiusRad(distanceAu)`, `AU_KM`.

### Events
- `sunRiseTransitSet(t0, latitudeRad, longitudeRad, opts?)`: first rise, transit and set in the 24 h 2 min window from `t0`, and `state` (`normal`, `polarDay`, `polarNight`). Threshold `h0Rad`, default -50 arcminutes on the airless altitude.
- `sunTwilights(...)`: civil (-6), nautical (-12), astronomical (-18 degrees).
- `sunLongitudeCrossing(year, targetLongitudeRad, deltaT?)`, `sunSeasons(year, deltaT?)`, `zodiacIngresses(year, deltaT?)`.
- `STANDARD_RISE_SET_ALTITUDE_RAD`.

### Lower level
`nutation(T)`, `meanObliquityRad(T)`, `equationOfEquinoxesRad`, `earthHeliocentric(T)` (T in Julian millennia for `earthHeliocentric`, Julian centuries from J2000.0 for the nutation functions), `ASTRO_VALIDATED_FROM_YEAR`, `ASTRO_VALIDATED_TO_YEAR`.

## Edge-case behaviour
Every function returns finite numbers for finite input. At the poles `sunTopocentric` returns finite numbers; rise and set return `null` with `state` polar day or night when the Sun does not cross the threshold. Leap seconds, DST transitions, the date line, year boundaries and years far outside the validated range are covered in `src/edge-cases.test.ts`.

## Regenerating the data modules
`pnpm exec tsx tools/validation/scripts/generate-data.ts` rebuilds `src/data/*.ts` from `tools/validation/raw/` and records the sha256 of each raw file in the module header. `--refetch` downloads the raw files again. The truncation cutoffs are constants at the top of that script.

## Tests
`pnpm exec vitest run packages/astro tools/validation`. Gate measurements: `pnpm exec tsx tools/validation/scripts/gate1-report.ts`. Coverage: `pnpm exec vitest run --coverage --coverage.include='packages/astro/src/**'`.
