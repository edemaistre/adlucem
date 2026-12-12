/**
 * Interaction counting for the "print-ready PDF in at most 12 interactions" criterion. An interaction is a click
 * on a control, a key press on a control, or one field entry (the whole run of typing in one field counts once).
 * The page-side collector records raw events; countInteractions applies the rules to the log.
 */
export interface RawEvent {
  type: 'click' | 'input' | 'change' | 'keydown';
  tag: string;
  inputType?: string;
  /** Unique element identity (id, or a path). */
  target: string;
  key?: string;
  ctrl?: boolean;
  meta?: boolean;
}

const TEXTUAL = new Set(['text', 'search', 'number', 'date', 'time', 'range', 'email', 'tel', 'url', 'password', '']);
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

export function countInteractions(events: readonly RawEvent[]): number {
  let n = 0;
  let lastFieldTarget: string | null = null;
  for (const e of events) {
    if (e.type === 'input') {
      const textual = e.tag === 'textarea' || (e.tag === 'input' && TEXTUAL.has(e.inputType ?? ''));
      if (!textual) continue;
      if (lastFieldTarget !== e.target) n++;
      lastFieldTarget = e.target;
      continue;
    }
    if (e.type === 'keydown') {
      const printable = !!e.key && e.key.length === 1 && !e.ctrl && !e.meta && (e.tag === 'textarea' || (e.tag === 'input' && TEXTUAL.has(e.inputType ?? '')));
      if (printable || !e.key || MODIFIERS.has(e.key)) continue;
    }
    lastFieldTarget = null;
    if (e.type === 'click') {
      if (['button', 'a', 'summary'].includes(e.tag) || (e.tag === 'input' && ['checkbox', 'radio', 'file'].includes(e.inputType ?? ''))) n++;
    } else if (e.type === 'change') {
      if (e.tag === 'select') n++;
    } else if (e.type === 'keydown') {
      n++;
    }
  }
  return n;
}

/** Source of the page-side collector, to inject with addInitScript. Events accumulate in window.__interactions. */
export const COLLECTOR_SOURCE = `(() => {
  const log = (window.__interactions = []);
  const id = (el) => el.id || el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.tagName + ':' + [...(el.parentElement ? el.parentElement.children : [])].indexOf(el);
  const rec = (type) => (e) => {
    // script-made events (such as the click on the temporary download link) are not interactions
    if (!e.isTrusted) return;
    const hit = e.target instanceof Element ? e.target : null;
    if (!hit) return;
    // a click on the text or icon inside a button is a click on the button
    const el = (type === 'click' && hit.closest('button, a, summary, input, select, textarea')) || hit;
    log.push({ type, tag: el.tagName.toLowerCase(), inputType: el instanceof HTMLInputElement ? el.type : undefined, target: id(el), key: e.key, ctrl: e.ctrlKey, meta: e.metaKey });
  };
  for (const t of ['click', 'input', 'change', 'keydown']) document.addEventListener(t, rec(t), true);
})();`;
