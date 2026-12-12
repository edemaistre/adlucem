# ADR-0006 Exporters: own writers

Status: accepted for the overnight run 2026-12-12 (owner review pending, see docs/MORNING_REVIEW.md).

SVG, DXF (R12 ASCII, widest compatibility), CSV and PDF are written by our own code from the Drawing IR. The PDF writer emits vector paths and base-14 font text in millimetre-exact user units, which keeps the bundle small and the output deterministic and lets the true-scale claim be verified by an independent parser (pdfjs-dist in tests, Poppler tools from the command line). XLSX is not produced tonight (CSV only). Solid and mesh exports are out of scope for this run.
