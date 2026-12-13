import { instruments } from '@adlucem/gnomonics';
import { useMemo } from 'react';
import { Icon } from '../components/icons.tsx';
import { useT } from '../i18n/index.ts';
import { Dial2D } from '../view2d/Dial2D.tsx';
import { useSolverState } from './solverState.ts';

/** The sheet of the measurement once the orientation is found; before that, an empty state that says what to do. */
export default function SolverStage() {
  const t = useT();
  const { outcome } = useSolverState();
  const ir = useMemo(() => (outcome?.kind === 'done' ? instruments.solver.renderSolver(outcome.params) : null), [outcome]);
  return (
    <div className="inst-stage" data-testid="solver-stage">
      <div className="inst-stage-head">
        <h2 className="gn-h">{t('inst.solver.title')}</h2>
        {ir ? <p className="gn-hint">{t('inst.solver.sheetHelp')}</p> : null}
      </div>
      {ir ? (
        <Dial2D source={{ ir, error: null }} />
      ) : (
        <div className="gn-empty inst-stage-empty" role="status">
          <Icon name="compass" />
          <p className="gn-h">{t('dial.solver.emptyTitle')}</p>
          <p className="gn-hint">{t('inst.solver.noRun')}</p>
        </div>
      )}
    </div>
  );
}
