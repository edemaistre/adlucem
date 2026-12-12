import { test, expect } from '@playwright/test';

test('walking skeleton: horizontal dial renders on the production build', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.getByTestId('dial')).toBeVisible();
  expect(await page.locator('[data-testid=dial] polyline').count()).toBeGreaterThan(10);
  expect(errors).toEqual([]);
});
