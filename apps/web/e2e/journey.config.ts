import { defineConfig, devices } from '@playwright/test';

/**
 * Gate 3 journeys (journey-*.spec.ts) against the production build served on port 4173 (ADLUCEM_JOURNEY_PORT overrides it). Run one engine at a time:
 *   ADLUCEM_ENGINES=chromium pnpm exec playwright test -c e2e/journey.config.ts      (from apps/web)
 * The build goes to a private folder so it cannot clash with dist/ or with the build another piece of work is using.
 * The preview is started with --bypass-lock because Vite allows one preview per project otherwise. A server that already
 * listens on 4173 is reused, so start the final one from the build you want to certify.
 */
const engines = (process.env.ADLUCEM_ENGINES ?? 'chromium').split(',');
const all = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] } as const;
const PORT = Number(process.env.ADLUCEM_JOURNEY_PORT ?? 4173);
const OUT = 'node_modules/.cache/adlucem-journey';

export default defineConfig({
  testDir: '.',
  testMatch: /journey-.*\.spec\.ts/,
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: '../node_modules/.cache/adlucem-journey-results',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'off', locale: 'en-GB', timezoneId: 'Europe/Paris', viewport: { width: 1366, height: 900 }, acceptDownloads: true },
  projects: engines.map((name) => ({ name, use: all[name as keyof typeof all] })),
  webServer: {
    cwd: '..',
    command: `pnpm exec vite build --outDir ${OUT} --emptyOutDir && pnpm exec vite preview --bypass-lock --outDir ${OUT} --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
