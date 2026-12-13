# Third-party notices

AdLucem is released under the MIT licence (see `LICENSE`). It uses the following material under its own terms.

## Code that ships in the application

| Component | Licence |
|---|---|
| React and React DOM | MIT |
| fflate | MIT |
| three.js (3D view, loaded only when opened) | MIT |
| Electron (desktop builds only) | MIT, with the Chromium licences in `LICENSES.chromium.html` inside each desktop build |

## Fonts (served from the application, no font request leaves the origin)

- Inter: SIL Open Font License 1.1, text in `apps/web/public/fonts/OFL-Inter.txt`.
- JetBrains Mono: SIL Open Font License 1.1, text in `apps/web/public/fonts/OFL-JetBrainsMono.txt`.

## Astronomical data and formulas

The kernel stores tables derived from published sources, each named in the header of its module. Sources, licences and what is not confirmed are listed in `docs/licences-data.md`. In short:

- IAU 2000B nutation coefficients, derived from ERFA `nut00b.c` (BSD-3-Clause, NumFOCUS Foundation, derived from IAU SOFA). The complete file with its licence text is kept in `tools/validation/raw/nut00b.c`. The software is derived from SOFA, it is not SOFA.
- VSOP87 version D (Bretagnon and Francou, Bureau des Longitudes, distributed by IMCCE) and the IERS EOP 20 C04 series (Paris Observatory): openly published, cited in the module headers. Their redistribution terms are not stated in the files. If you hold rights in these data and want a change, open an issue.
- IANA leap-seconds list and tz database: public domain.
- Espenak and Meeus delta T polynomials (NASA): published coefficients, attributed.
- JPL Horizons output (test fixtures): public JPL data, request parameters recorded with each fixture.

## Artwork

The seven dial-type illustrations in `apps/web/src/assets/dial-types/` were generated with the "Nano Banana 3 SVG Layering" model on Scenario, then edited for size (the white background group and the embedded content-credentials metadata blob were removed). They are included under the project licence.

## Test and development tools

Vitest, fast-check, Playwright, ESLint, TypeScript, Vite, astronomy-engine (secondary test oracle) and the other development dependencies are listed in `package.json` and are not part of the shipped application.
