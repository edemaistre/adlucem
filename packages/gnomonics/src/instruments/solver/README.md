# Shadow-point orientation solver

Phase 4 solver (a) of the master plan: find the orientation of an unknown plane (a wall, a board, a roof) from two or more timed shadow tips of a temporary perpendicular gnomon. No compass and no level are needed. Conventions are those of `docs/conventions.md` sections 5 and 7. Pure TypeScript, radians inside, millimetres on the drawing, no clock, no randomness.

## What you do on site

1. Fix a straight stick (the gnomon) square to the surface, with its foot on a point you mark. Measure its height above the surface, or leave the height unknown and let the solver estimate it (it then needs a little more data).
2. Draw on the surface two lines through the foot: a **horizontal line** (use any spirit level, or a string with a weight and the line square to it; it does not have to point anywhere in particular) and the **plumb or slope line** square to it, pointing up the surface. In the plane's own axes these are:
   - `u`: along the horizontal line. For a viewer facing the surface (the Sun side) `u` points to the right. For a wall facing south this is East.
   - `v`: up the surface along the line of steepest ascent. On a vertical wall this is straight up; on a sloping roof it points up the slope; on a table it is any direction, and the answer then reports which one you chose (see below).
3. At two or more instants, spread over at least an hour (the more the better), mark the tip of the stick's shadow and write down the UTC time. Measure each tip as `xMm` along `u` and `yMm` along `v` from the foot, in millimetres (negative to the left or down). A watch with the right second is enough: one minute of clock error is about 0.25 degree of Sun motion.
4. Enter the place (latitude, longitude), the times and the tips.

The solver returns the normal azimuth `A_n` (compass direction the surface faces, from North clockwise) and the tilt from the horizontal, with their covariance and a confidence ellipse, the equivalent wall declination and reclination (document package `planeToWall`), a residual per observation, outlier flags, warnings and the list of other solutions that fit nearly as well.

Horizontal surfaces: when the tilt is 0 the normal has no azimuth, and `A_n` reports the direction that your `v` axis would point away from (conventions.md section 5: for tilt 0, `v` is opposite to `A_n`). That is the information you need to place a horizontal dial.

## Public API (`index.ts`)

```ts
solveOrientation(params: SolverParams): SolverResult      // { ok: true, ... } or { ok: false, errors }, never throws
validateSolverParams(params: unknown): ValidationError[]  // structural checks only
renderSolver(params: SolverParams): DrawingIR              // the sheet, provenance on every entity
simulateSolver(place, plane, heightMm, instantMs): SolverShadowState   // where the shadow tip falls for a known plane
predictTipKernel(Adeg, tiltDeg, heightMm, sunEnu): [x, y] | null       // the kernel nodus shadow used as the model
SOLVER_LAYERS, OUTLIER_RULE_TEXT, chi2Quantile, chi2Cdf
```

`SolverParams`:

| field | unit and convention |
|---|---|
| `place.latitudeDeg` | degrees, north positive, [-90, 90] |
| `place.longitudeDeg` | degrees, east positive, [-180, 180] |
| `place.timeZone?` | IANA name, a label only: instants are UTC |
| `gnomonHeightMm?` | mm above the surface along the normal; omit or `null` when unknown (estimated) |
| `observations[]` | `{ instantMs, xMm, yMm, sigmaMm? }`: UTC ms since 1970; tip in the plane axes `u`, `v` from the foot, mm; `sigmaMm` one standard deviation per coordinate |
| `options?` | `defaultSigmaMm`, `outlierProbability` (0.9973), `excludeOutliers` (false), `skipOutlierTest` (false), `maxIterations` (200) |
| `drawing?` | `marginMm` (40), `dayPathStepMinutes` (10) |

`SolverSuccess`: `estimate {normalAzimuthDeg, tiltDeg, heightMm}`, `heightEstimated`, `covariance` (order azimuth, tilt, then height; deg squared, deg times mm, mm squared), `standardErrors`, `confidence95` (ellipse semi-axes in degrees), `wall {declinationDeg, reclinationDeg}`, `residuals[]` (predicted tip, observed minus predicted in mm, leave-one-out distance, `outlier`, `excluded`), `chiSquared`, `degreesOfFreedom`, `sigmaUsedMm`, `sigmaAssumed`, `sigmaEstimated`, `rmsResidualMm`, `alternatives[]`, `ambiguous`, `conditioning`, `warnings[]` (codes `TIME_SPAN_SHORT`, `ILL_CONDITIONED`, `SIGMA_ASSUMED`, `SIGMA_ESTIMATED`, `AMBIGUOUS`, `TILT_AT_BOUND`, `OUTLIERS`, `OUTLIER_TEST_UNAVAILABLE`, `NOT_CONVERGED`, `DUPLICATE_INSTANTS`), `outlierRule`, `iterations`, `converged`.

Errors (`code`): `place`, `height`, `observations`, `observation`, `sigma`, `options` (structure), `sun` (the Sun is below the horizon at an instant), `solve` (no plane lit at every instant explains the tips). Every error names the field.

## Model

The tip of the shadow of a point at height `h` on the plane normal is `P = (-h s'x / s'z, -h s'y / s'z)` with `s' = (s.u, s.v, s.n)` (conventions.md section 7, the kernel nodus shadow: `predictTipKernel` calls `planeFrame`, `toPlane` and `shadowPoint`). The Sun direction `s` comes from the astronomy kernel (`sunDirectionEnu`, apparent geocentric place, no refraction). Unknowns: `A_n`, tilt, and `h` when it is not given. Each observation gives two equations, so two observations fix the two angles (four equations for two unknowns) and three fix the angles and the height with margin.

Fit: weighted least squares by Levenberg-Marquardt with analytic derivatives (checked against central differences of the kernel model in the tests), from many starts: for every pair of observations a rigid-frame (TRIAD) estimate and the two roots of the distance equations `n.s_i = h / |(x_i, y_i, h)|`, plus a grid of 56 azimuth and tilt pairs. The model is unchanged by `(A, tau, h) -> (A + 180 degrees, -tau, -h)`; solutions are brought to `tau` in [0, 180] and `h > 0`. All distinct local minima are kept.

Covariance: `sigma^2 (J^T W J)^-1` at the solution in degrees (and mm for the height). With `sigmaMm` on every observation `sigma` is known and used as given. Otherwise it is estimated from the residuals (`sigmaEstimated`) when there are residual degrees of freedom, and 1 mm is assumed otherwise (`sigmaAssumed`, with a warning). The 95 percent region of the angles is the ellipse `d^T C^-1 d <= 5.99`; for three parameters the chi-squared quantile with 3 degrees of freedom (7.81) applies.

## Ambiguity ("mirror" solutions)

For two distinct Sun directions and a known height the exact rotation from the horizon frame to the plane frame is unique (two directions known in both frames fix it). The two roots of the distance-only equations are a genuine mirror pair, but only one agrees with the measured `u` and `v` directions, so the least-squares solution is unique and `alternatives` stays empty. Near-mirror solutions appear mainly when the height is unknown and the observations are close in time: all other local minima within a chi-squared difference of 4 of the best are listed in `alternatives` with `ambiguous: true` and a warning. Measured: with 2 observations, unknown height, spans of 0.4 to 1.2 h, 35 of 600 trials were flagged and the truth was among the reported solutions in 33 of them (`solver.oracle.test.ts`). Adding an observation at another time of day resolves them.

## Outliers

Sequential leave-one-out (rule text in `OUTLIER_RULE_TEXT`): each observation is predicted from the fit of the others; the one with the largest squared Mahalanobis distance of its prediction error (tip noise plus covariance of that fit) is flagged and removed if it exceeds the chi-squared quantile with 2 degrees of freedom at the outlier probability (0.9973, about 11.83), then the test repeats on the rest. It needs at least 3 observations (4 when sigma is estimated). Flagged observations stay in the estimate unless `excludeOutliers` is set. Measured: a 25 sigma slip on one of 5 observations was flagged in 300 of 300 trials, clean observations were flagged in 6 of 1200 (with a slip present) and in 6 of 3200 (clean data, 0.19 percent against 0.27 nominal).

## Conditioning

`conditioning.wellConditioned` is false, with a warning, when the time span is under 20 minutes (`TIME_SPAN_SHORT`), or the scaled normal matrix has a condition number of 100 or more, or a standard error on an angle exceeds 5 degrees (`ILL_CONDITIONED`). The condition number is that of the normal matrix after unit-diagonal scaling (collinearity between the parameters). Always read the standard errors too: long shadows give small errors even for short spans. Short spans matter most when the height is unknown (measured coverage 90.7 percent for spans of 0.3 to 1 hour, see below).

## Drawing IR

`renderSolver` draws the sheet on the plane axes in mm, y up: `cut` the sheet border, `furniture` the gnomon foot and the `u` and `v` axes, `engrave` crosses at the observed tips, `hours` circles at the predicted tips for the observed instants, `construction` the residual segments, `declination` the predicted shadow path through each observed UTC day, `analemma` the predicted tip at the first observed UTC time through the year, `text` the labels and the estimate. Every entity carries provenance (`kind`, `label`, and date, hour angle or declination where they apply). Output is deterministic: the canonical serialisation is byte-identical across runs. Invalid input renders a text-only error sheet (layer `text`, kind `solverError`).

## Measured performance against the Gate 4 numbers

Run `pnpm exec vitest run packages/gnomonics/src/instruments/solver --silent=false` to print them. Last run:

- Noise-free recovery, 300 seeded cases (2 to 6 observations, tilt 3 to 177 degrees, kernel Sun): worst angle error 1.1e-13 degree (limit 0.01). Unknown height, 200 cases: 1.1e-13 degree and 2.3e-13 mm. Tilt 0 and 180: 9e-15 degree.
- Same with the independent astronomy-engine Sun (3 or more observations over 3 hours or more, 300 cases): worst error 8.6e-3 degree. That is the effect of the 0.003 degree difference between the two Suns, amplified by the geometry; with 2 observations over 1 hour it reached 1.5e-2 degree.
- Two observations against an independent direct solution (rigid-frame alignment, written in the test): worst difference 1.1e-13 degree over 300 cases (limit 1e-9). With noisy tips, an independent Nelder-Mead search on the test's ray cast lands within 2.5e-7 degree of the solver.
- Coverage of the 95 percent region, 10,000 seeded trials, sigma 1 mm, tips of 100 to 500 mm, 3 to 5 observations over 1.5 hours or more: known height 94.92 percent (n=3 94.59, n=4 94.35, n=5 95.84), unknown height 94.81 percent. Mean standardised error A -0.018 and tilt -0.012 (known height), -0.011 and -0.008 (unknown); rms 0.998 and 0.995, 1.018 and 1.021 (a calibrated estimator gives 0 and 1).
- Outside the Gate 4 protocol, spans of 0.3 to 1 hour, 3000 trials each: known height 95.30 percent, unknown height 90.67 percent (64 runs flagged ambiguous, 111 with a conditioning warning).

## Limits

- The model is a point nodus on a surface that is flat; the Sun is a point (no penumbra: read the centre of the shadow tip, and sigma should include that blur, about 9 mm per metre of shadow length).
- No atmospheric refraction in the Sun position (under 0.1 degree above 10 degrees of altitude).
- The in-plane axes `u` and `v` must be right-handed as seen from the Sun side with `v` pointing up the slope. A `v` axis drawn downwards gives the wrong solution or `TILT_AT_BOUND`.
- Horizontal planes: the azimuth is the direction opposite to your `v` axis, see above.
