import { defineConfig, devices } from '@playwright/test';

/**
 * Feature specs (feature-*.spec.ts) against an already running server, no build step.
 * Used by the QA review: build with `pnpm exec vite build --outDir node_modules/.cache/adlucem-qa`, serve it with
 * `pnpm exec vite preview --bypass-lock --outDir node_modules/.cache/adlucem-qa --port 4177`, then run
 * `pnpm exec playwright test -c e2e/qa-core.config.ts`. It does not share a build folder or a port with core.config.ts.
 */
const engines = (process.env.ADLUCEM_ENGINES ?? 'chromium').split(',');
const all = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] } as const;
const PORT = Number(process.env.ADLUCEM_QA_PORT ?? 4177);

export default defineConfig({
  testDir: '.',
  testMatch: /feature-.*\.spec\.ts/,
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.ADLUCEM_WORKERS ? Number(process.env.ADLUCEM_WORKERS) : 3,
  reporter: [['list']],
  outputDir: '../node_modules/.cache/adlucem-qa-results',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'off', locale: 'en-US', timezoneId: 'Europe/Paris' },
  projects: engines.map((name) => ({ name, use: all[name as keyof typeof all] })),
});
