import { PRESET_IDS, PRESET_LABELS } from '@adlucem/document';
import { DialTypeArt } from '../components/DialTypeArt.tsx';
import { useLocale, useT } from '../i18n/index.ts';
import { docLang } from '../i18n/docLang.ts';
import { useStore, useUi } from '../state/hooks.tsx';
import { applyPreset } from '../state/actions.ts';

/**
 * The type of dial: horizontal, vertical, declining, inclined, polar, equatorial, meridian. Used in the Guided flow and at the top of the
 * Expert Wall tab, so the type can be changed at any time. Changing it rebuilds the wall, gnomon and lines for the new type and keeps the
 * place, the size, the name and the language; Undo brings the previous dial back.
 */
export function DialTypePicker({ compact }: { compact?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const ui = useUi();
  const lang = docLang(locale);
  return (
    <fieldset className="gn-guided__fieldset">
      <legend className="gn-over">{t('guided.wall.choose')}</legend>
      <div className={`gn-guided__presets${compact ? ' gn-guided__presets--compact' : ''}`}>
        {PRESET_IDS.map((p) => (
          <div className="gn-guided__preset" key={p}>
            <input type="radio" name="preset" id={`preset-${p}`} checked={ui.presetId === p} onChange={() => applyPreset(store, p)} data-testid={`preset-${p}`} />
            <label htmlFor={`preset-${p}`} className="gn-choice">
              <DialTypeArt preset={p} width={compact ? 64 : 84} />
              <span className="gn-guided__preset-text">
                <span className="gn-guided__preset-title">{PRESET_LABELS[p][lang]}</span>
                <span className="gn-hint">{t(`preset.help.${p}`)}</span>
              </span>
            </label>
          </div>
        ))}
      </div>
      <p className="gn-hint">{t('guided.wall.changeNote')}</p>
    </fieldset>
  );
}
