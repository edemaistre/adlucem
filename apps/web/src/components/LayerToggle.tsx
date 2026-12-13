import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** Layer chip under the drawing: a pressed-state button with a line sample coloured by the layer token (it also acts as the legend). */
export function LayerToggle({ pressed, onPressedChange, colour, children, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'children'> & { pressed: boolean; onPressedChange: (next: boolean) => void; /** A CSS colour from the tokens, for instance 'var(--d-hour)'. */ colour: string; children: ReactNode }) {
  return (
    <button type="button" className="gn-toggle" aria-pressed={pressed} onClick={() => onPressedChange(!pressed)} {...rest}>
      <span className="gn-sw" style={{ color: colour }} aria-hidden="true" />
      {children}
    </button>
  );
}
