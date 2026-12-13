/** Lazy entry points of the instruments area: its code and the kernel modules it uses load only when a tab opens. */
import { lazy } from 'react';

export const InstrumentsPanel = lazy(() => import('./InstrumentsPanel.tsx'));
export const InstrumentsStage = lazy(() => import('./InstrumentsStage.tsx'));
export const SolverPanel = lazy(() => import('./SolverPanel.tsx'));
export const SolverStage = lazy(() => import('./SolverStage.tsx'));
