import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Icon, type IconName } from './icons.tsx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** primary (ink fill, ONE per window), secondary (surface, border), ghost (default, no chrome), danger (red text). */
  variant?: ButtonVariant;
  /** Compact 28 px (drawing toolbar, dialogs). */
  sm?: boolean;
  /** Icon on the left of the label (16 px), or the only content when `iconOnly`. */
  icon?: IconName;
  /** Square icon button: `aria-label` is then required, it is the accessible name and the tooltip text. */
  iconOnly?: boolean;
  /** Keeps the button in place, shows a pulsing ring and sets aria-busy. The button is not disabled so that focus is kept. */
  loading?: boolean;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = { primary: ' gn-btn--primary', secondary: ' gn-btn--secondary', ghost: '', danger: ' gn-btn--danger' };

export function Button({ variant = 'ghost', sm, icon, iconOnly, loading, className, children, type = 'button', onClick, ref, ...rest }: ButtonProps) {
  const cls = `gn-btn${VARIANT_CLASS[variant]}${iconOnly ? ' gn-btn--icon' : ''}${sm ? ' gn-btn--sm' : ''}${className ? ` ${className}` : ''}`;
  return (
    <button ref={ref} type={type} className={cls} aria-busy={loading ? true : undefined} onClick={loading ? (e) => e.preventDefault() : onClick} {...rest}>
      {loading ? <span className="gn-spinner" aria-hidden="true" /> : icon ? <Icon name={icon} size={iconOnly ? 18 : 16} /> : null}
      {iconOnly ? null : children}
    </button>
  );
}
