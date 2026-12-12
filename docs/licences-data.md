# Data sources and licences (astronomy kernel)

| Data | Used for | Source | Licence or terms | Where stored |
|---|---|---|---|---|
| VSOP87 version D, Earth (Bretagnon and Francou 1988) | Earth heliocentric position | `https://ftp.imcce.fr/pub/ephem/planets/vsop87/VSOP87D.ear` | Data of the Bureau des Longitudes, distributed openly by IMCCE and CDS. The terms of distribution carry no stated restriction; the original paper is cited in the generated module header. | `tools/validation/raw/VSOP87D.ear`, truncated copy in `packages/astro/src/data/vsop87d-earth.ts` |
| IAU 2000B nutation series | Nutation | ERFA `nut00b.c`, `https://raw.githubusercontent.com/liberfa/erfa/master/src/nut00b.c` | BSD-3-Clause (ERFA, NumFOCUS), derived from IAU SOFA. The licence text must travel with redistributed copies of the file. | `tools/validation/raw/nut00b.c`, coefficients in `packages/astro/src/data/nut00b-data.ts` |
| IERS and IANA leap seconds | TAI minus UTC | `https://data.iana.org/time-zones/tzdb/leap-seconds.list` | Public domain (IANA tz database) | `tools/validation/raw/leap-seconds.list`, `packages/astro/src/data/leap-seconds-data.ts` |
| delta T polynomials | delta T before 1972 and after 2027 | Espenak and Meeus, NASA Eclipse Web Site, `https://eclipse.gsfc.nasa.gov/SEhelp/deltatpoly2004.html` | NASA web content; coefficients are published facts with attribution. | `tools/validation/raw/espenak-deltat-polynomials.html`, constants in `packages/astro/src/deltat.ts` (checked against the stored page by `tools/validation/src/provenance.test.ts`) |
| Mean obliquity (IAU 2006), sidereal time (Meeus 12.4), refraction (Saemundsson, Meeus 16.4), Meeus calendar algorithms | Formulas in the kernel | Capitaine et al. 2003 and Meeus, Astronomical Algorithms, 2nd ed. | Published formulas, written out in the code with references in comments | `packages/astro/src/*.ts` |
| JPL Horizons output | Test fixtures | `https://ssd.jpl.nasa.gov/api/horizons.api`, ephemeris DE441 | JPL data is public; the fixtures record URL, retrieval time and request parameters | `tools/validation/fixtures/sun-*.json` |
| Python `zoneinfo` (system tzdata) | Test fixture for the time-zone provider | Python 3 standard library | PSF licence; tzdata is public domain | `tools/validation/fixtures/tz-zoneinfo.json` |
| `astronomy-engine` 2.1.19 | Secondary oracle in unit tests (about 1 arcminute) | npm | MIT | development dependency only |
| `fast-check` | Property tests | npm | MIT | development dependency only |

Not confirmed from a primary legal text in this run: the redistribution terms of the IMCCE VSOP87 files. The files are openly downloadable and the truncated coefficients are a derived table with the source named in its header. Someone with a legal remit should confirm before a public release (see `docs/MORNING_REVIEW.md`).
