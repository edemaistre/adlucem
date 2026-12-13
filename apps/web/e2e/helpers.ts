import type { Page } from '@playwright/test';

/** Open the app with empty storage (first load of the test only; reloads keep what the app saved). */
export async function fresh(page: Page, query = 'test=1'): Promise<void> {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__seeded')) {
      localStorage.clear();
      sessionStorage.setItem('__seeded', '1');
    }
  });
  await page.goto(`/?${query}`);
  await page.getByTestId('dial').waitFor();
}

export const NOON_SUMMER = Date.UTC(2026, 5, 21, 10, 0, 0);

export async function scrubTo(page: Page, instantMs: number): Promise<void> {
  await page.evaluate((t) => (window as unknown as { __adlucem: { store: { scrubTo(t: number): void } } }).__adlucem.store.scrubTo(t), instantMs);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function docOf(page: Page): Promise<Record<string, any>> {
  return page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __adlucem: { store: { getDocument(): unknown } } }).__adlucem.store.getDocument())));
}

export function collectErrors(page: Page): string[] {
  const errs: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  return errs;
}

export async function expert(page: Page): Promise<void> {
  await page.getByTestId('mode-expert').click();
}
