import { Component, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Segmented } from '../components/Segmented.tsx';
import { useT, useLocale, type TFunction } from '../i18n/index.ts';
import { localiseVars } from '../state/format.ts';
import { View3D, WatchPanel, hasView3d } from '../state/modules.ts';
import { StageToolsHost, useDoc, useStageToolsElement, useStore, useTime, useUi } from '../state/hooks.tsx';
import { Dial2D } from '../view2d/Dial2D.tsx';

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

function ThreeD() {
  const t = useT();
  const doc = useDoc();
  const time = useTime();
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(webglAvailable()), []);
  if (!View3D) return <p className="placeholder" data-testid="view3d-placeholder">{t('view.3dMissing')}</p>;
  if (gl === false) return <p className="placeholder" role="status" data-testid="view3d-nogl">{t('view.3dNoWebgl')}</p>;
  if (gl === null) return <p className="placeholder">{t('common.loading')}</p>;
  return (
    <Boundary fallback={<p className="placeholder" role="alert">{t('view.3dFailed')}</p>}>
      <Suspense fallback={<p className="placeholder" role="status">{t('common.loading')}</p>}>
        <View3D doc={doc} instantMs={time.instantMs} t={t} />
      </Suspense>
    </Boundary>
  );
}

function Watch() {
  const t = useT();
  const locale = useLocale();
  const doc = useDoc();
  const time = useTime();
  if (!WatchPanel) return <p className="placeholder" data-testid="watch-placeholder">{t('view.watchMissing')}</p>;
  // Module messages carry raw numbers; the shell formats them for the interface language (decimal comma in French).
  const tl: TFunction = (key, vars) => t(key, localiseVars(locale, vars));
  return <WatchPanel doc={doc} instantMs={time.instantMs} t={tl} />;
}

/**
 * The 60 px drawing toolbar and the view under it. On the left the view switch (Dial, 3D, Dial and watch). The right side is a slot
 * (StageTools in state/hooks.tsx) that the dial drawing fills with its line navigation and zoom groups.
 */
export function ViewTabs() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const [slot, setSlot] = useStageToolsElement();
  void hasView3d;
  return (
    <div className="gn-stage__inner">
      <div className="gn-stage__tools" role="toolbar" aria-label={t('stage.viewTools')}>
        <Segmented
          label={t('view.tabs')}
          value={ui.view}
          onChange={(v) => store.setUi({ view: v })}
          options={[
            { value: '2d', label: t('view.tab.2d'), testId: 'view-2d' },
            { value: '3d', label: t('view.tab.3d'), testId: 'view-3d' },
            { value: 'watch', label: t('view.tab.watch'), testId: 'view-watch' },
          ]}
        />
        <div className="gn-stage__slot" ref={setSlot} />
      </div>
      <StageToolsHost element={slot}>
        <div className="gn-stage__view" id="view-panel" role="region" aria-label={t('stage.region')} data-view={ui.view} tabIndex={ui.view === 'watch' ? 0 : undefined}>
          {ui.view === '2d' ? <Dial2D /> : null}
          {ui.view === '3d' ? <ThreeD /> : null}
          {ui.view === 'watch' ? <Watch /> : null}
        </div>
      </StageToolsHost>
    </div>
  );
}
