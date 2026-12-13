import { cloneElement, useCallback, useEffect, useId, useRef, useState, type FocusEvent, type PointerEvent, type ReactElement } from 'react';

type Placement = 'top' | 'bottom' | 'start' | 'end';
interface ChildProps {
  'aria-describedby'?: string;
  onPointerEnter?: (e: PointerEvent<HTMLElement>) => void;
  onPointerLeave?: (e: PointerEvent<HTMLElement>) => void;
  onFocus?: (e: FocusEvent<HTMLElement>) => void;
  onBlur?: (e: FocusEvent<HTMLElement>) => void;
}

/** :focus-visible tells keyboard focus from a mouse click; an engine without the selector counts as keyboard. */
function isFocusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * Tooltip with a 400 ms hover delay (mouse and pen), shown at once on keyboard focus (:focus-visible), dismissed with Escape (WCAG 1.4.13).
 * The child is a single focusable element; it receives aria-describedby. A touch screen has no hover: the tooltip is not shown there
 * (CSS) and an icon button must carry its own aria-label, which is the rule for every icon button.
 */
export function Tooltip({ label, placement = 'top', delay = 400, children }: { label: string; placement?: Placement; delay?: number; children: ReactElement<ChildProps> }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [dx, setDx] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const clear = (): void => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = useCallback((immediate: boolean) => {
    clear();
    if (immediate) setOpen(true);
    else timer.current = setTimeout(() => setOpen(true), delay);
  }, [delay]);
  const hide = useCallback(() => {
    clear();
    setOpen(false);
  }, []);
  useEffect(() => clear, []);
  // Keep the tip inside the viewport: measure once it is visible and shift it sideways.
  useEffect(() => {
    if (!open || !tip.current || (placement !== 'top' && placement !== 'bottom')) return;
    const r = tip.current.getBoundingClientRect();
    const left = r.left - dx;
    const right = r.right - dx;
    const margin = 8;
    const vw = document.documentElement.clientWidth;
    const shift = left < margin ? margin - left : right > vw - margin ? vw - margin - right : 0;
    setDx(shift);
  }, [open, placement]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const p = children.props;
  const child = cloneElement(children, {
    'aria-describedby': [p['aria-describedby'], id].filter(Boolean).join(' '),
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      p.onPointerEnter?.(e);
      if (e.pointerType !== 'touch') show(false);
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      p.onPointerLeave?.(e);
      hide();
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      p.onFocus?.(e);
      if (isFocusVisible(e.currentTarget)) show(true);
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      p.onBlur?.(e);
      hide();
    },
  });
  return (
    <span className="gn-tipwrap">
      {child}
      <span ref={tip} id={id} role="tooltip" className="gn-tip" data-placement={placement} data-open={open} style={{ ['--tip-dx' as string]: `${dx}px` }}>
        {label}
      </span>
    </span>
  );
}
