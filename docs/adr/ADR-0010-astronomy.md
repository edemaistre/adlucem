# ADR-0010 Astronomy: own implementation, external validation

Status: accepted for the overnight run 2026-12-12 (owner review pending, see docs/MORNING_REVIEW.md).

Sun position and time scales are our own implementation of published algorithms (Meeus, Reda and Andreas, IAU nutation, VSOP87 series for the Earth fetched from the public IMCCE or CDS distribution with provenance recorded). astronomy-engine is a dev dependency used only as a coarse independent oracle. JPL Horizons is the primary reference and is queried over HTTPS to build stored fixtures with provenance.
