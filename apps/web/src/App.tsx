import { useEffect } from 'react';
import { Suspense } from 'react';
import { InstrumentsStage, SolverStage } from './instruments/lazy.tsx';
import { Dialog } from './components/Dialog.tsx';
import { PUBLIC_LOCALES, setLocale, useLocale, useT, type Locale } from './i18n/index.ts';
import { AboutDialog } from './panels/AboutDialog.tsx';
import { DocumentsPanel } from './panels/DocumentsPanel.tsx';
import { ExpertPanel } from './panels/ExpertPanel.tsx';
import { GuidedFlow } from './panels/GuidedFlow.tsx';
import { NoticeBar } from './panels/Notice.tsx';
import { TimeBar } from './panels/TimeBar.tsx';
import { ViewTabs } from './panels/ViewTabs.tsx';
import { THEMES, setTheme, useTheme, type Theme } from './theme.ts';
import { useClock } from './state/clock.ts';
import { useCanUndoRedo, useStore, useUi } from './state/hooks.tsx';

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

function Header() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const locale = useLocale();
  const theme = useTheme();
  const { canUndo, canRedo } = useCanUndoRedo();
  return (
    <header className="app-header">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <h1>{t('app.title')}</h1>
        <p className="tagline">{t('app.tagline')}</p>
      </div>
      <div className="header-actions">
        <div className="mode" role="group" aria-label={t('mode.label')}>
          <button type="button" aria-pressed={ui.mode === 'guided'} onClick={() => store.setUi({ mode: 'guided' })} data-testid="mode-guided">
            {t('mode.guided')}
          </button>
          <button type="button" aria-pressed={ui.mode === 'expert'} onClick={() => store.setUi({ mode: 'expert' })} data-testid="mode-expert">
            {t('mode.expert')}
          </button>
        </div>
        <button type="button" onClick={() => store.undo()} disabled={!canUndo} data-testid="undo" title={t('history.undoHint')}>
          {t('history.undo')}
        </button>
        <button type="button" onClick={() => store.redo()} disabled={!canRedo} data-testid="redo" title={t('history.redoHint')}>
          {t('history.redo')}
        </button>
        <button type="button" onClick={() => store.setUi({ dialog: 'documents' })} data-testid="open-documents">
          {t('docs.button')}
        </button>
        <button type="button" onClick={() => store.setUi({ dialog: 'about' })} data-testid="open-about">
          {t('about.open')}
        </button>
        <div className="field inline-field theme-field">
          <label htmlFor="theme" className="field-label">{t('theme.label')}</label>
          <select id="theme" value={theme} onChange={(e) => setTheme(e.target.value as Theme)} data-testid="theme">
            {THEMES.map((n) => (
              <option key={n} value={n}>
                {t(`theme.${n}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field inline-field">
          <label htmlFor="locale" className="field-label">{t('lang.label')}</label>
          <select id="locale" value={locale} onChange={(e) => setLocale(e.target.value as Locale)} data-testid="locale">
            {PUBLIC_LOCALES.map((l) => (
              <option key={l} value={l}>
                {t(`lang.${l}`)}
              </option>
            ))}
            {!PUBLIC_LOCALES.includes(locale) ? <option value={locale}>{locale}</option> : null}
          </select>
        </div>
      </div>
    </header>
  );
}

export function App() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  useClock();
  useUndoShortcuts();
  const stage = ui.mode === 'expert' && (ui.expertTab === 'instruments' || ui.expertTab === 'solver') ? ui.expertTab : null;
  return (
    <>
      <a className="skip-link" href="#main">
        {t('app.skip')}
      </a>
      <Header />
      <NoticeBar />
      <div className="layout">
        <aside className="controls" aria-label={t('app.controls')}>
          {ui.mode === 'guided' ? <GuidedFlow /> : <ExpertPanel />}
        </aside>
        <main id="main" tabIndex={-1} className="stage" aria-label={t('app.stage')}>
          {stage === null ? (
            <ViewTabs />
          ) : (
            <Suspense fallback={<p className="placeholder" role="status">{t('common.loading')}</p>}>
              {stage === 'instruments' ? <InstrumentsStage /> : <SolverStage />}
            </Suspense>
          )}
        </main>
        {stage === null ? <TimeBar /> : null}
      </div>
      <footer className="app-footer">
        <small>{t('app.footer')}</small>
      </footer>
      <AboutDialog open={ui.dialog === 'about'} onClose={() => store.setUi({ dialog: null })} />
      <Dialog open={ui.dialog === 'documents'} onClose={() => store.setUi({ dialog: null })} title={t('docs.title')} wide>
        <DocumentsPanel onDone={() => store.setUi({ dialog: null })} />
      </Dialog>
    </>
  );
}
