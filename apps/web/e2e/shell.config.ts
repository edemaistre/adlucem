import { defineConfig, devices } from '@playwright/test';

/**
 * Config for the application-core feature specs (feature-*.spec.ts). It builds into a private folder and serves on
 * its own port, so it cannot clash with a build or server used by other work in the same repository.
 */
const engines = (process.env.ADLUCEM_ENGINES ?? 'chromium').split(',');
const all = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] } as const;
const PORT = Number(process.env.ADLUCEM_SHELL_PORT ?? 4396);
const OUT = 'node_modules/.cache/adlucem-shell';

export default defineConfig({
  testDir: '.',
  testMatch: /feature-.*\.spec\.ts/,
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.ADLUCEM_WORKERS ? Number(process.env.ADLUCEM_WORKERS) : 3,
  reporter: [['list']],
  outputDir: '../node_modules/.cache/adlucem-shell-results',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'off', locale: 'en-US', timezoneId: 'Europe/Paris' },
  projects: engines.map((name) => ({ name, use: all[name as keyof typeof all] })),
  webServer: {
    cwd: '..',
    command: `pnpm exec vite build --outDir ${OUT} --emptyOutDir && pnpm exec vite preview --bypass-lock --outDir ${OUT} --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
