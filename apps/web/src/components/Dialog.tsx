import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '../i18n/index.ts';
import { Icon } from './icons.tsx';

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

/**
 * Modal dialog on the native <dialog> element: focus trap, Escape, and focus returns to the opener. gn-dialog look: radius 14, shadow 3,
 * a head with the title (gn-h) and an icon close button, a scrolling body. `wide` is for the Documents and Export dialogs.
 * Only one primary button should sit in a dialog: put it in `footer`.
 */
export function Dialog({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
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
    <dialog ref={ref} className={`gn-dialog${wide ? ' gn-dialog--wide' : ''}`} aria-labelledby={titleId} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {open ? (
        <>
          <div className="gn-dialog__head">
            <h2 id={titleId} className="gn-h">{title}</h2>
            <button type="button" onClick={onClose} className="gn-btn gn-btn--icon gn-btn--sm close" aria-label={t('common.close')} title={t('common.close')}>
              <Icon name="close" />
            </button>
          </div>
          <div className="gn-dialog__body">{children}</div>
          {footer ? <div className="gn-dialog__foot">{footer}</div> : null}
        </>
      ) : null}
    </dialog>
  );
}
