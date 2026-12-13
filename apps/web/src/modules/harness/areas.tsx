/**
 * Stand-alone page for the screens of the dial area (dial view, 3D, dial and watch gap, instruments, solver) inside a plain two-column frame:
 * a 320 px panel and a stage, as in the shell, without the shell. Development aid, not part of the application build.
 * Query: area (dial|3d|watch|instruments|solver), theme (light|dark|system), locale (en|fr|en-XA), t (ISO UTC instant), test=1.
 * Run: pnpm --filter @adlucem/web exec vite --config src/modules/harness/vite.config.ts --port <free port>, then open /areas.html?area=dial
 */
import { StrictMode, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../styles/fonts.css';
import '../../styles/tokens.css';
import '../../styles/components.css';
import '../../styles/app.css';
import '../../styles/dial.css';
import '../../styles/instruments.css';
import '../../theme.ts';
import { initI18n, useT } from '../../i18n/index.ts';
import { Dial2D } from '../../view2d/Dial2D.tsx';
import { StoreProvider, useDoc, useTime } from '../../state/hooks.tsx';
import { registerModuleCatalogs, View3D, WatchPanel } from '../../state/modules.ts';
import { AppStore } from '../../state/store.ts';
import { InstrumentsPanel, InstrumentsStage, SolverPanel, SolverStage } from '../../instruments/lazy.tsx';

initI18n();
registerModuleCatalogs();
const q = new URLSearchParams(location.search);
const area = q.get('area') ?? 'dial';
const store = new AppStore(undefined, q.has('t') ? Date.parse(q.get('t')!) : Date.UTC(2026, 5, 21, 10, 0, 0));
if (q.has('test')) (window as unknown as Record<string, unknown>)['__adlucem'] = { store };

function Stage(): ReactNode {
  const doc = useDoc();
  const time = useTime();
  const t = useT();
  switch (area) {
    case '3d': return View3D ? <Suspense fallback={null}><View3D doc={doc} instantMs={time.instantMs} t={t} /></Suspense> : null;
    case 'watch': return WatchPanel ? <WatchPanel doc={doc} instantMs={time.instantMs} t={t} /> : null;
    case 'instruments': return <InstrumentsStage />;
    case 'solver': return <SolverStage />;
    default: return <Dial2D />;
  }
}
function Panel(): ReactNode {
  if (area === 'instruments') return <InstrumentsPanel />;
  if (area === 'solver') return <SolverPanel />;
  return null;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider store={store}>
      <div style={{ display: 'grid', gridTemplateColumns: Panel() ? '320px minmax(0, 1fr)' : 'minmax(0, 1fr)', blockSize: '100vh', overflow: 'hidden' }}>
        {area === 'instruments' || area === 'solver' ? (
          <aside style={{ padding: 20, overflowY: 'auto', background: 'var(--surface)', borderInlineEnd: '1px solid var(--line)' }}>
            <Suspense fallback={null}><Panel /></Suspense>
          </aside>
        ) : null}
        <main style={{ display: 'flex', flexDirection: 'column', minInlineSize: 0, minBlockSize: 0, overflowY: 'auto', background: 'var(--canvas)' }}>
          <Suspense fallback={null}><Stage /></Suspense>
        </main>
      </div>
    </StoreProvider>
  </StrictMode>,
);
