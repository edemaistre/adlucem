import { instruments } from '@adlucem/gnomonics';
import { useMemo } from 'react';
import { useT } from '../i18n/index.ts';
import { Dial2D } from '../view2d/Dial2D.tsx';
import { useSolverState } from './solverState.ts';

export default function SolverStage() {
  const t = useT();
  const { outcome } = useSolverState();
  const ir = useMemo(() => (outcome?.kind === 'done' ? instruments.solver.renderSolver(outcome.params) : null), [outcome]);
  return (
    <div className="instrument-stage" data-testid="solver-stage">
      <h2 className="stage-title">{t('inst.solver.title')}</h2>
      {ir ? (
        <>
          <p className="field-help">{t('inst.solver.sheetHelp')}</p>
          <Dial2D source={{ ir, error: null }} />
        </>
      ) : (
        <p className="placeholder" role="status">{t('inst.solver.noRun')}</p>
      )}
    </div>
  );
}
