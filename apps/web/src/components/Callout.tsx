import type { ReactNode } from 'react';
import { Icon } from './icons.tsx';

/** Inline message. `info` (sky), `error` (danger border, role="alert") or `ok`. Colour never carries the meaning alone: the icon and the text do. */
export function Callout({ kind = 'info', children, role }: { kind?: 'info' | 'error' | 'ok'; children: ReactNode; role?: 'status' | 'alert' }) {
  const r = role ?? (kind === 'error' ? 'alert' : undefined);
  return (
    <div className={`gn-callout${kind === 'info' ? '' : ` gn-callout--${kind}`}`} role={r}>
      <Icon name={kind === 'ok' ? 'check' : 'info'} />
      <div>{children}</div>
    </div>
  );
}
