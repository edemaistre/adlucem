import type { Page } from '@playwright/test';

export interface ExternalRequestWatch {
  /** Requests whose origin is not the app origin, as seen when the page issued them (`request`), whether or not they succeeded. */
  attempted: () => string[];
  /** The subset that failed (offline, blocked, refused). */
  failed: () => string[];
  /** All external attempts, deduplicated. Empty means no request left the app origin. */
  external: () => string[];
}

/** Origin of a URL, or null for data:, blob:, about: and other schemes that never leave the browser. */
export function networkOrigin(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'ws:' || u.protocol === 'wss:' ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * Records every request of the page (page.on('request'), which fires before the network is touched, so it also sees attempts
 * made while the context is offline) and every failed one (page.on('requestfailed')), and flags those whose origin differs
 * from `appOrigin`. Install it before the navigation it must cover.
 */
export function watchExternalRequests(page: Page, appOrigin: string): ExternalRequestWatch {
  const attempted: string[] = [];
  const failed: string[] = [];
  page.on('request', (r) => {
    const o = networkOrigin(r.url());
    if (o !== null && o !== appOrigin) attempted.push(r.url());
  });
  page.on('requestfailed', (r) => {
    const o = networkOrigin(r.url());
    if (o !== null && o !== appOrigin) failed.push(r.url());
  });
  return { attempted: () => [...attempted], failed: () => [...failed], external: () => [...new Set([...attempted, ...failed])] };
}
