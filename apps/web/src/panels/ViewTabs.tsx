import { Component, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Tabs } from '../components/Tabs.tsx';
import { useT, useLocale, type TFunction } from '../i18n/index.ts';
import { localiseVars } from '../state/format.ts';
import { View3D, WatchPanel, hasView3d } from '../state/modules.ts';
import { useDoc, useStore, useTime, useUi } from '../state/hooks.tsx';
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

export function ViewTabs() {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const tabs = [
    { id: '2d', label: t('view.tab.2d') },
    { id: '3d', label: t('view.tab.3d') },
    { id: 'watch', label: t('view.tab.watch') },
  ];
  void hasView3d;
  return (
    <Tabs idBase="view" tabs={tabs} active={ui.view} onChange={(id) => store.setUi({ view: id as '2d' | '3d' | 'watch' })} label={t('view.tabs')}>
      {ui.view === '2d' ? <Dial2D /> : null}
      {ui.view === '3d' ? <ThreeD /> : null}
      {ui.view === 'watch' ? <Watch /> : null}
    </Tabs>
  );
}
