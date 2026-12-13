import { defineConfig, devices } from '@playwright/test';

const engines = (process.env.ADLUCEM_ENGINES ?? 'chromium').split(',');
const all = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] } as const;
/** 4173 by default; ADLUCEM_PORT picks another one when that port is taken. */
const PORT = Number(process.env.ADLUCEM_PORT ?? 4173);

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'off' },
  projects: engines.map((name) => ({ name, use: all[name as keyof typeof all] })),
  webServer: {
    command: `pnpm build && pnpm exec vite preview --bypass-lock --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
