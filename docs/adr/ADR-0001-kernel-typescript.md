# ADR-0001 Kernel language: TypeScript

Status: accepted for the overnight run 2026-12-12 (owner review pending, see docs/MORNING_REVIEW.md).

The kernel (astro, gnomonics, document, drawing) is pure TypeScript in strict mode, no host API, enforced by an ESLint rule set (no clock, no randomness, no window, process or fetch, no imports from higher layers). Rust compiled to WebAssembly was weighed: it would remove JavaScript-engine floating-point differences, but the kernel only uses IEEE-754 double arithmetic and the elementary functions of Math, whose last-bit results may differ across engines by about 1 ulp; the 1e-6 mm cross-engine tolerance is orders of magnitude above that. TypeScript keeps one language from kernel to UI, the smallest bundle and the widest contributor reach. Revisit if a cross-engine golden-file test ever shows a difference above 1e-9 mm.
