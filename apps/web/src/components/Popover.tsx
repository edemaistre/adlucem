import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * A popover panel hung under a button: it holds real content (sections, fields, buttons), not just a list of commands, so it is a
 * non-modal dialog and not a menu. Opens on click, closes on Escape (focus goes back to the button), on a click outside, or when focus
 * leaves it. The content is a function of `close`, so an action can close the panel first (a dialog it opens then returns focus to the button).
 */
export function Popover({ label, triggerLabel, trigger, triggerClassName, testId, align = 'start', panelClassName, title, children }: { label: string; triggerLabel?: string; trigger: ReactNode; triggerClassName: string; testId?: string; align?: 'start' | 'end'; panelClassName?: string; title?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = (refocus = true): void => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('[data-autofocus], button:not([disabled]), input, select')?.focus();
    const onDown = (e: PointerEvent): void => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  return (
    <span
      ref={wrap}
      className="gn-menuwrap"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          close(true);
        }
      }}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (open && next && !wrap.current?.contains(next)) setOpen(false);
      }}
    >
      <button ref={btn} type="button" className={triggerClassName} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={triggerLabel} title={title} data-testid={testId} onClick={() => setOpen((o) => !o)}>
        {trigger}
      </button>
      {open ? (
        <div ref={panel} id={id} role="dialog" aria-label={label} className={`gn-pop gn-float${align === 'end' ? ' gn-pop--end' : ''}${panelClassName ? ` ${panelClassName}` : ''}`}>
          {children(close)}
        </div>
      ) : null}
    </span>
  );
}
