# ADR-0002 Monorepo and tooling

Status: accepted for the overnight run 2026-12-12 (owner review pending, see docs/MORNING_REVIEW.md).

pnpm workspaces with internal packages consumed as TypeScript source (no build step for packages, Vite and Vitest resolve TS directly). TypeScript 6.0.3 (typescript-eslint 8.75 supports up to 6.0.x, TypeScript 7 is not yet supported by it), Vitest 5 for unit and property tests with fast-check, ESLint 10 flat config, Playwright for end-to-end tests. Versions are pinned exactly in package.json files. All dependencies are MIT or Apache-2.0, except @axe-core/playwright (MPL-2.0, dev only, never shipped) if added.
