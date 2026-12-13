import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';

/** One of two to four exclusive choices shown as cards in a grid (<ChoiceGrid>): a 22 px icon and a label. The active card has a 1 px ink border plus an inner ring. */
export function ChoiceCard({ pressed, icon, children, className, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { pressed: boolean; icon?: IconName; children: ReactNode }) {
  return (
    <button type="button" className={`gn-choice${className ? ` ${className}` : ''}`} aria-pressed={pressed} {...rest}>
      {icon ? <Icon name={icon} size={22} /> : null}
      {children}
    </button>
  );
}

export function ChoiceGrid({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="gn-choice-grid" role="group" aria-label={label}>
      {children}
    </div>
  );
}
