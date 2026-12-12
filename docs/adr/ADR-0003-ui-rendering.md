# ADR-0003 UI framework and rendering

Status: accepted for the overnight run 2026-12-12 (owner review pending, see docs/MORNING_REVIEW.md).

React 19 with Vite 8, as a static single-page application and PWA, no server rendering. 2D is drawn straight from the Drawing IR as SVG. 3D uses three.js on WebGL2 and is loaded lazily so the initial JavaScript stays under the 350 kB gzipped budget. WebGPU is not used tonight.
