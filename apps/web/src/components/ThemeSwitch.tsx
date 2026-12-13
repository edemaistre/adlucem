import { useId } from 'react';
import { useT } from '../i18n/index.ts';
import { THEME_CHOICES, useTheme, type ThemeChoice } from '../theme.ts';
import { SelectInput } from './controls.tsx';

/**
 * Interim theme control: Light, Dark, System. Used by the header until the shell agent replaces it with the theme button of the design.
 * It only talks to useTheme(); the data-testid "theme" and the id "theme" are kept from the former Look select.
 */
export function ThemeSwitch() {
  const t = useT();
  const { choice, setChoice } = useTheme();
  const gen = useId();
  return (
    <div className="gn-field gn-field--inline theme-field">
      <label htmlFor={`theme-${gen}`} className="gn-label">{t('theme.label')}</label>
      <SelectInput id={`theme-${gen}`} value={choice} onChange={(e) => setChoice(e.target.value as ThemeChoice)} data-testid="theme">
        {THEME_CHOICES.map((c) => (
          <option key={c} value={c}>
            {t(`theme.${c}`)}
          </option>
        ))}
      </SelectInput>
    </div>
  );
}
