import { useState } from 'react';
import { useT } from '../i18n/index.ts';

/**
 * The discreet (?) next to a setting. The explanation stays in the page (so a screen reader reads it as the description of the field
 * whether it is shown or not) and the button shows or hides it. Open state is per field and not remembered.
 */
export function useHelp(): { open: boolean; toggle: () => void } {
  const [open, setOpen] = useState(false);
  return { open, toggle: () => setOpen((o) => !o) };
}

export function HelpToggle({ open, onToggle, helpId, name }: { open: boolean; onToggle: () => void; helpId: string; name?: string }) {
  const t = useT();
  return (
    <button type="button" className="gn-helpbtn" aria-expanded={open} aria-controls={helpId} aria-label={name ? t('help.about', { name }) : t('help.aboutThis')} onClick={onToggle} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); onToggle(); } }}>
      <span aria-hidden="true">?</span>
    </button>
  );
}
