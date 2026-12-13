import type { ReactNode } from 'react';

/** Short read-only information. `sun` is the "now" chip. `dot` adds the status dot (colour through `dotColour`, for instance 'var(--ok)'). */
export function Chip({ sun, dot, dotColour, children }: { sun?: boolean; dot?: boolean; dotColour?: string; children: ReactNode }) {
  return (
    <span className={`gn-chip${sun ? ' gn-chip--sun' : ''}`}>
      {dot || sun ? <span className="gn-dot" style={dotColour ? { color: dotColour } : undefined} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
