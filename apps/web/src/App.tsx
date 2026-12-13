import { Suspense, useEffect, useState } from 'react';
import { InstrumentsStage, SolverStage } from './instruments/lazy.tsx';
import { Dialog } from './components/Dialog.tsx';
import { ToastProvider } from './components/Toast.tsx';
import { useT } from './i18n/index.ts';
import { DeleteDialog, EraseDialog, NewDialog, RenameDialog } from './panels/NewAndEraseDialogs.tsx';
import { AboutDialog } from './panels/AboutDialog.tsx';
import { WelcomeDialog, shouldShowWelcome } from './panels/WelcomeDialog.tsx';
import { DocumentsPanel } from './panels/DocumentsPanel.tsx';
import { ExpertPanel, ExpertRail } from './panels/ExpertPanel.tsx';
import { ExportsPanel } from './panels/ExportsPanel.tsx';
import { TopBar } from './panels/TopBar.tsx';
import { Button } from './components/Button.tsx';
import { GuidedFlow } from './panels/GuidedFlow.tsx';
import { NoticeBar } from './panels/Notice.tsx';
import { TimeBar } from './panels/TimeBar.tsx';
import { ViewTabs } from './panels/ViewTabs.tsx';
import { useClock } from './state/clock.ts';
import { useExportDialog, useStore, useUi } from './state/hooks.tsx';

function useUndoShortcuts(): void {
  const store = useStore();
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'TEXTAREA') return;
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        store.undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        store.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);
}

export function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}

function Shell() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const exportDialog = useExportDialog();
  const [drawer, setDrawer] = useState(false);
  useClock();
  useUndoShortcuts();
  // First visit: the introduction opens once (not for a shared link, an automated browser or the test URL).
  useEffect(() => {
    if (shouldShowWelcome()) store.setUi({ dialog: 'welcome' });
  }, [store]);
  const expert = ui.mode === 'expert';
  const stage = expert && (ui.expertTab === 'instruments' || ui.expertTab === 'solver') ? ui.expertTab : null;
  // Below 1100 px the panel is a drawer over the drawing: the rail opens it, Escape or the scrim closes it. It is always shown above 1100 px (CSS).
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);
  return (
    <div className="gn-app" data-mode={ui.mode}>
      <a className="skip-link" href="#main">
        {t('app.skip')}
      </a>
      <TopBar />
      <NoticeBar />
      {expert ? (
        <div className="gn-main" data-drawer={drawer}>
          <div className="gn-railhost" onClick={() => setDrawer(true)}>
            <ExpertRail />
          </div>
          <aside className="gn-panel" aria-label={t('app.controls')}>
            <Button sm iconOnly icon="close" className="gn-panel__close" aria-label={t('common.close')} onClick={() => setDrawer(false)} />
            <ExpertPanel />
          </aside>
          <div className="gn-scrim" aria-hidden="true" onClick={() => setDrawer(false)} />
          <main id="main" tabIndex={-1} className="gn-stage" aria-label={t('app.stage')}>
            {stage === null ? (
              <>
                <ViewTabs />
                <TimeBar />
              </>
            ) : (
              <div className="gn-stage__inner">
                <div className="gn-stage__view" data-view={stage}>
                  <Suspense fallback={<p className="placeholder" role="status">{t('common.loading')}</p>}>
                    {stage === 'instruments' ? <InstrumentsStage /> : <SolverStage />}
                  </Suspense>
                </div>
              </div>
            )}
          </main>
        </div>
      ) : (
        <main id="main" tabIndex={-1} className="gn-guided-host" aria-label={t('app.controls')}>
          <GuidedFlow />
        </main>
      )}
      <RenameDialog open={ui.dialog === 'rename'} onClose={() => store.setUi({ dialog: null })} />
      <NewDialog open={ui.dialog === 'new'} onClose={() => store.setUi({ dialog: null })} />
      <DeleteDialog open={ui.dialog === 'delete'} onClose={() => store.setUi({ dialog: null })} />
      <EraseDialog open={ui.dialog === 'erase'} onClose={() => store.setUi({ dialog: null })} />
      <AboutDialog open={ui.dialog === 'about'} onClose={() => store.setUi({ dialog: null })} />
      <WelcomeDialog open={ui.dialog === 'welcome'} onClose={() => store.setUi({ dialog: null })} />
      <Dialog open={ui.dialog === 'documents'} onClose={() => store.setUi({ dialog: null })} title={t('docs.title')} wide>
        <DocumentsPanel onDone={() => store.setUi({ dialog: null })} />
      </Dialog>
      <Dialog open={exportDialog.open} onClose={() => exportDialog.setOpen(false)} title={t('shell.exportTitle')} wide>
        <ExportsPanel primary />
      </Dialog>
    </div>
  );
}
