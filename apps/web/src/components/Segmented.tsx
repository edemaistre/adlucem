import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';

export interface SegmentedOption<V extends string> {
  value: V;
  label: ReactNode;
  icon?: IconName;
  testId?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

/** Two to four exclusive options (mode, view): a group of buttons with aria-pressed. The active one is a raised plate. */
export function Segmented<V extends string>({ options, value, onChange, label, className }: { options: SegmentedOption<V>[]; value: V; onChange: (v: V) => void; label: string; className?: string }) {
  return (
    <div className={`gn-seg${className ? ` ${className}` : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} aria-label={o.ariaLabel} title={o.ariaLabel} disabled={o.disabled} data-testid={o.testId} onClick={() => onChange(o.value)}>
          {o.icon ? <Icon name={o.icon} size={16} /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}
