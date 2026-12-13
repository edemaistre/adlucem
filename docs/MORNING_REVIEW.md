# Morning review: owner items

Copied from the `[owner]` items of the master plan gates, plus decisions to confirm. Nothing here blocked the run.

## Gate 0
- [owner] Approve conventions (`docs/conventions.md`), decision records (`docs/adr/`), and answer section 9. The defaults adopted are listed in `docs/DECISIONS.md`.
- [owner] Skipped by order tonight: PRD, capability matrix, scorecard, risk register, landscape, preview and production deployments.
- [owner] `docs/conventions.md` section 9 (mapping to the literature) is marked **[to verify]**: it was not checked against the books.

## Gate 3
- [owner] Print one dial, check the calibration ruler (200 mm within ±0.5 mm), assemble it. On the first sunny day compare with true solar time (target ±2 minutes) and log the result. Must be logged before Gate 5.
- [owner] One person who has never made a dial completes the first journey unaided in under two minutes.
- [owner] Not run tonight: the desktop tracer bullet on macOS, Windows and Linux.
- [owner] Gate 3 journey J2 is resolved by the kernel change (numerals carry the civil clock hour with daylight saving, see the next section); J2 now PASSes. Please confirm the rule (`docs/gates/GATE-3.md`, deviation 1).

## Exporters (packages/exporters)
- [owner] Print one tiled PDF from the exporters at 100% (A4 or Letter), measure the printed calibration ruler (the Gate 3 item covers 200 mm over two sheets: the ruler on each sheet is 100 mm between the outer ticks), and assemble two sheets with the registration crosses.
- [owner] Open one DXF export in the CAD or laser software you use and check layers, units (millimetres) and that text with a degree sign displays. R12 has no unit variable and no line weight, and text outside ASCII is written as `\U+XXXX`.
- [owner] Open one SVG export in Inkscape or Illustrator and confirm the layers show as layers. Not run tonight: neither program is installed here (checked: well-formed XML, headless Chromium size, own parser).
- [owner] Read the wording the app passes to the build-and-install sheet in English and French; the exporter holds no wording of its own.
- [owner] Gate 2: the gallery document `equatorial-rome` (perpendicular gnomon 90 mm high on a 300 mm circle) renders no hour or declination lines: the declination circles have radius z cot(dec) of at least 208 mm and fall outside the plate. The preset gnomon height for the equatorial dial should be at most about 0.2 x size. Owner of packages/document to adjust.

## Gate 1 (astronomy and time kernel)
- [owner] G1.3 is PARTIAL: the 0.005 degree limit holds for latitudes below 88 degrees (max 0.0015 degree over 4,000 samples) and is exceeded between 88 and 90 degrees (max 0.075 degree at 89.9), probably from polar motion that the kernel does not model. Decide whether polar caps need IERS polar-motion data (a fetched table with a stated end date) or an accepted exclusion. See `docs/error-budget.md` section 4.
- [owner] UT1 is taken as UTC (up to 0.9 s). Decide whether to carry an IERS UT1-UTC table for 1972 to now for users who need better than 1 s. See `docs/error-budget.md` section 3.
- [owner] Delta T after 2027-06-28 is an extrapolation; its stated uncertainty (4.9 s in 2050, 61 s in 2200) is an engineering estimate, not a validated figure.
- [owner] NREL SPA worked example not used (server unreachable from the run environment): fetch NREL/TP-560-34302 and add its published example as a secondary check.
- [owner] `standardOffsetMinutes` is wrong inside a year of a permanent change of standard time, and for negative or double daylight saving (19 listed zones). Decide whether a better rule (an extra data source for isDST) is worth a dependency.
- [owner] `docs/licences-data.md`: confirm the redistribution terms of the IMCCE VSOP87 files and keep the ERFA BSD-3 licence text with `nut00b-data.ts` before any public release.
- [owner] Modules: look at the 3D view on a real GPU (the checks ran in headless Chromium with software WebGL) and try the offline reload once in your own browser after the shell wires vite.offline-plugin.ts (see DECISIONS.md, offline entry).
- [owner] Modules install sheet: read the alignment steps and the "how to read the dial" text for a vertical declining wall and a horizontal dial; the French wording was written for this run and not reviewed by a native reader other than the author.
- 2026-12-12 Gate 2 audit: repository-wide pnpm lint fails only in apps/web (dist-offline-e2e bundles and a few src files); the owner may want dist-offline-e2e added to the ESLint ignores.
- Gate 2 hardening (2026-12-13): the equatorial-rome gallery dial now renders hour lines and the summer solstice declination circle (gnomon 30 mm); the earlier entry about it is resolved. packages/astro and tools/validation deltat tests were red during the full run (another agent was editing astro, eop.ts); not part of the Gate 2 packages.

## Phase 3 web application core (apps/web)
- [owner] City list not built: no openly licensed gazetteer could be fetched. Decide whether to bundle one (for example GeoNames cities with population above 15,000, CC BY 4.0, about 1 MB compressed) or keep typed coordinates only.
- [owner] Run the app once in your own browser on a real display: drag the layers, print the PDF at 100 percent and measure the 100 mm ruler with a rule. The checks ran in headless browsers and read the PDF structure, not a paper print.
- [owner] French copy was written for this run and not reviewed by a native reader (labels, help texts, PDF captions, about dialog).
- [owner] Time zone list shows all of Intl.supportedValuesOf plus UTC (about 300 entries) in a plain list box with a search field. A map based picker would need a data source.
- 2026-12-13 Shell: repository wide pnpm lint still fails on apps/web/dist-offline-e2e (generated bundles of the modules agent); the shell sources, the e2e specs and the tests lint clean. Adding dist-offline-e2e and dist-core style build folders to the ESLint ignores in eslint.config.js (not an apps/web file) fixes it.
- 2026-12-13 Shell: Safari does not focus a button on click and leaves links out of the Tab order by default; the dialog code remembers the last clicked control so focus still returns to the opener.
- Gate 2 hardening (2026-12-13): thick polar styles now draw reading-edge hour lines and the noon gap. The edge rule (outer boundary of the shadow band) is the project own choice, documented in docs/conventions.md section 7 and tested against a brute-force slab oracle, but not checked against a book: [owner] please confirm before a thick-style dial is fabricated.

## Gate 1 hardening (2026-12-13)
- [owner] `docs/licences-data.md`: the IERS EOP C04 file (hpiers.obspm.fr, retrieved 2026-12-12) carries no licence text. The module stores a 4-day sample of it. Confirm the redistribution terms before any public release.
- [owner] The `Instant` of `@adlucem/astro` is now UTC (UT1 = UTC + UT1-UTC from IERS data, 0 before 1972); it was read as UT1. `docs/conventions.md` still says UT1 and was not mine to edit; apps and packages that pass a clock reading now get the correct sidereal time, a change of up to 0.9 s of dial time between 1972 and 2027. Update the convention text.
- [owner] Azimuth and hour angle from `sunTopocentric` now refer to the astronomical north (towards the rotation pole), as JPL Horizons does, not the geodetic north (option `polarMotionArcsec: false` restores the old behaviour). Difference up to 0.7 arcsec over cos(latitude). Confirm the definition for dials in the polar caps.
- Gate 1 G1.3 is not fully closed: within 0.02 degree of a pole (2.2 km) the azimuth differs from Horizons by up to 0.04 degree inside the EOP data, 0.34 degree outside it, and by degrees at exactly 90 degrees, because the IERS C04 and the Horizons EOP files differ by 3 to 30 mas of pole position. Elevation agrees to 0.0002 degree. Details in docs/error-budget.md section 4.
- UT1-UTC and polar motion after 2026-11-09 are extrapolations (stated uncertainty 0.31 s at one year, 1.8 s cap). Refresh `tools/validation/raw/eopc04.1962-now.txt` with `generate-eop-data.ts --refetch` before relying on dates after about mid-2027.
- `standardOffsetMinutes` is still wrong in the year of a permanent change of standard time and for negative or double daylight saving (now 20 zones, America/Anchorage added). No rule on Intl offsets fixes it (three were measured); the earlier owner question about an extra data source stands.
- [owner] Analemmatic dial (kernel only, not wired in the UI): hour points are read from the shadow direction of the stick, not from the tip; check the construction against a book (Waugh, Savoie) before building a garden dial. Source: packages/gnomonics/src/instruments/analemmatic/README.md.
## Kernel fixes after Gate 3 (FIX-EQ, FIX-NUM, FIX-DST)
- [owner] Civil clock labels: with civil time and daylight saving, an uncorrected dial in Paris labels the apparent-noon line XIV (the watch shows about 13:41), and the longitude-corrected dial labels it XIII. Confirm this is the wanted reading of "daylight-saving numerals" (rule in `docs/conventions.md` section 7); with daylight saving off the numerals stay the apparent hours.
- [owner] Equatorial preset now has a style perpendicular to the plate of 0.15 x size and draws one declination line (the face is lit only in the summer half of the year). Check against a book dial if a real equatorial dial is fabricated.
- [owner] Numerals may be drawn smaller than the document height (down to 60 percent) when they would not fit; the web UI could show `RenderInfo.warnings`.

## Bifilar dial (extra instrument)

- [owner] Check the bifilar dial against a published design (Michnik or Foster-Mayall: height ratio and numbering) before fabricating one; the derivation and the physical ray-cast test cover the geometry, not the literature. Files: packages/gnomonics/src/instruments/bifilar/ (README.md there). Exports are not wired into gnomonics index.ts.
- [owner] Equatorial ring (kernel only, exports not wired): check the reading conventions against a real ring dial or Waugh/Rohr (pattern orientation, 30 degrees per hour of the pinhole variant, rod date as lit-strip edge). Not verified against a book; the ray-cast oracle confirms the geometry only. Not wired into the web app.
- [owner] Solver (packages/gnomonics/src/instruments/solver): on a horizontal surface the tilt is 0 and the azimuth is the direction opposite to the user-drawn v axis; check that the web wording for this case is clear, and that the u/v explanation in the solver README matches what a person on site can measure.
