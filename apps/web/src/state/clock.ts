/** The only place that reads the real clock: it feeds instants into the store; every kernel function stays pure. */
import { useEffect } from 'react';
import { useStore } from './hooks.tsx';

export const DAY_MS = 86_400_000;
/** Day animation speed: one civil day in this many real seconds. */
export const DAY_PLAY_SECONDS = 12;
/** Year animation: one whole day every this many real milliseconds. */
export const YEAR_PLAY_STEP_MS = 55;

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useClock(): void {
  const store = useStore();
  useEffect(() => {
    store.tick(Date.now());
    const id = setInterval(() => {
      if (store.getTime().clock === 'now') store.tick(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [store]);

  useEffect(() => {
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | 0 = 0;
    let last = 0;
    let acc = 0;
    const reduced = prefersReducedMotion();
    const frame = (ts: number): void => {
      const mode = store.getTime().playing;
      if (mode === 'off') return;
      const dt = last === 0 ? 0 : Math.min(250, ts - last);
      last = ts;
      const cur = store.getTime().instantMs;
      if (mode === 'day') {
        store.tick(cur + (dt / (DAY_PLAY_SECONDS * 1000)) * DAY_MS);
      } else {
        acc += dt;
        const steps = Math.floor(acc / YEAR_PLAY_STEP_MS);
        if (steps > 0) {
          acc -= steps * YEAR_PLAY_STEP_MS;
          store.tick(cur + steps * DAY_MS);
        }
      }
      schedule();
    };
    const schedule = (): void => {
      if (reduced) timer = setTimeout(() => frame(performance.now()), 250);
      else raf = requestAnimationFrame(frame);
    };
    const unsub = store.subscribeTime(() => {
      if (store.getTime().playing !== 'off' && raf === 0 && timer === 0) {
        last = 0;
        acc = 0;
        schedule();
      }
      if (store.getTime().playing === 'off') {
        if (raf) cancelAnimationFrame(raf);
        if (timer) clearTimeout(timer);
        raf = 0;
        timer = 0;
      }
    });
    return () => {
      unsub();
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
  }, [store]);
}
