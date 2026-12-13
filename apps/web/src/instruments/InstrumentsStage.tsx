import { Icon } from '../components/icons.tsx';
import { useT } from '../i18n/index.ts';
import { Dial2D } from '../view2d/Dial2D.tsx';
import { useBuilt } from './InstrumentsPanel.tsx';

/** The drawing of the chosen instrument on the sheet, true to size. The drawing classes (d-*) and the toolbar are those of the dial view. */
export default function InstrumentsStage() {
  const t = useT();
  const { kind, built } = useBuilt();
  return (
    <div className="inst-stage" data-testid="instrument-stage" data-instrument={kind}>
      <div className="inst-stage-head">
        <h2 className="gn-h">{t(`inst.kind.${kind}`)}</h2>
        <p className="gn-hint">{t(`dial.inst.what.${kind}`)}</p>
      </div>
      {built.errors.length > 0 ? (
        <div className="gn-empty inst-stage-empty" role="status">
          <Icon name="info" />
          <p className="gn-h">{t('inst.noPreview')}</p>
          <p className="gn-hint">{t('dial.stage.errorHint')}</p>
        </div>
      ) : (
        <Dial2D source={{ ir: built.ir, error: null }} />
      )}
    </div>
  );
}
