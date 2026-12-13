import type { ReactNode } from 'react';

/** Floating plate that gathers compact buttons: zoom, line navigation. Children are Button sm / iconOnly or readouts. */
export function ToolGroup({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`gn-group${className ? ` ${className}` : ''}`} role="group" aria-label={label}>
      {children}
    </div>
  );
}
