import { useT } from '../i18n/index.ts';
import { Dial2D } from '../view2d/Dial2D.tsx';
import { useBuilt } from './InstrumentsPanel.tsx';

export default function InstrumentsStage() {
  const t = useT();
  const { kind, built } = useBuilt();
  return (
    <div className="instrument-stage" data-testid="instrument-stage" data-instrument={kind}>
      <h2 className="stage-title">{t(`inst.kind.${kind}`)}</h2>
      {built.errors.length > 0 ? (
        <p className="placeholder" role="status">{t('inst.noPreview')}</p>
      ) : (
        <Dial2D source={{ ir: built.ir, error: null }} />
      )}
    </div>
  );
}
