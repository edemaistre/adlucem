import { defineConfig, devices } from '@playwright/test';

const engines = (process.env.ADLUCEM_ENGINES ?? 'chromium').split(',');
const all = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] } as const;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'off' },
  projects: engines.map((name) => ({ name, use: all[name as keyof typeof all] })),
  webServer: {
    command: 'pnpm build && pnpm serve',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
