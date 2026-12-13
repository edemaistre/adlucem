import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from '../components/icons.tsx';

export interface MenuItem {
  id: string;
  label: ReactNode;
  icon?: IconName;
  /** Present for a choice among several (theme): the item is a radio and this says which one is on. */
  checked?: boolean;
  /** Short grey text at the end of the row. */
  detail?: ReactNode;
  testId?: string;
  onSelect: () => void;
}

/**
 * Menu button (WAI-ARIA menu button pattern): the trigger has aria-haspopup and aria-expanded, the list is role="menu", arrows, Home, End,
 * Escape (focus returns to the trigger) and Tab (closes). A click outside closes it. Choosing an item closes the menu first and gives
 * focus back to the trigger, so a dialog opened by the item returns focus there when it closes.
 * `className` and `children` style the trigger; the list and its rows use the gn-menu classes of shell.css.
 */
export function MenuButton({ label, menuLabel, items, className, children, align = 'start', testId, title }: { label?: string; menuLabel: string; items: MenuItem[]; className: string; children: ReactNode; align?: 'start' | 'end'; testId?: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const anyRadio = items.some((i) => i.checked !== undefined);

  const close = (focusTrigger: boolean): void => {
    setOpen(false);
    if (focusTrigger) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const rows = Array.from(list.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
    (rows.find((r) => r.getAttribute('aria-checked') === 'true') ?? rows[0])?.focus();
    const onDown = (e: PointerEvent): void => {
      const n = e.target as Node;
      if (list.current?.contains(n) || trigger.current?.contains(n)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  const onListKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const rows = Array.from(list.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') rows[(i + 1) % rows.length]?.focus();
    else if (e.key === 'ArrowUp') rows[(i - 1 + rows.length) % rows.length]?.focus();
    else if (e.key === 'Home') rows[0]?.focus();
    else if (e.key === 'End') rows[rows.length - 1]?.focus();
    else if (e.key === 'Escape') close(true);
    else if (e.key === 'Tab') setOpen(false);
    else return;
    if (e.key !== 'Tab') {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <span className="gn-menuwrap">
      <button
        ref={trigger}
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        title={title}
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {children}
      </button>
      {open ? (
        <div ref={list} id={id} role="menu" aria-label={menuLabel} className={`gn-menu gn-float${align === 'end' ? ' gn-menu--end' : ''}`} onKeyDown={onListKey}>
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              role={it.checked !== undefined ? 'menuitemradio' : 'menuitem'}
              aria-checked={it.checked !== undefined ? it.checked : undefined}
              tabIndex={-1}
              className="gn-menuitem"
              data-testid={it.testId}
              onClick={() => {
                close(true);
                it.onSelect();
              }}
            >
              {anyRadio ? <span className="gn-menuitem__mark">{it.checked ? <Icon name="check" size={16} /> : it.icon ? <Icon name={it.icon} size={16} /> : null}</span> : it.icon ? <Icon name={it.icon} size={16} /> : null}
              <span className="gn-menuitem__label">{it.label}</span>
              {it.detail ? <span className="gn-menuitem__detail">{it.detail}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
