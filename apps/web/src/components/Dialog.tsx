import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '../i18n/index.ts';

/**
 * Safari does not give focus to a button when it is clicked, so document.activeElement is the body when a dialog opens.
 * The last clicked control is remembered so that focus can still go back to the opener.
 */
let lastClicked: Element | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      lastClicked = e.target instanceof Element ? e.target.closest('button, a, summary, input, select') : null;
    },
    true,
  );
}

/** Modal dialog on the native <dialog> element: focus trap, Escape, and focus returns to the opener. */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<Element | null>(null);
  const titleId = useId();
  const t = useT();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const active = document.activeElement;
      returnTo.current = active && active !== document.body ? active : lastClicked;
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    } else if (!open && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
      (returnTo.current as HTMLElement | null)?.focus?.();
    }
  }, [open]);
  return (
    <dialog ref={ref} className={`dialog${wide ? ' wide' : ''}`} aria-labelledby={titleId} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {open ? (
        <div className="dialog-body">
          <div className="dialog-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" onClick={onClose} className="close">
              {t('common.close')}
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
