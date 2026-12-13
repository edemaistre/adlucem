import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import type { DialDocument } from '@adlucem/document';
import type { TFunction } from '../types.ts';
import { sceneDescription, type SceneDescription } from './scene.ts';
import { webglAvailable } from './webgl.ts';
import type { Engine } from './engine.ts';

export interface View3DProps {
  doc: DialDocument;
  instantMs: number;
  t: TFunction;
  /** Draw the kernel's shadow tip marker, the Sun and its rays. Default true. */
  markers?: boolean;
  /** Layers switched off in the 2D view: the lines and lettering on them are not drawn in 3D either. Default none. */
  hiddenLayers?: readonly string[];
}

type Status = 'checking' | 'loading' | 'ready' | 'unavailable' | 'lost' | 'error';

/** The icons of the toolbar, drawn as the design system's icons (grid 24, stroke 1.6): kept here so that the module stays independent of the shell. */
const ICON_PATH = {
  plus: 'M12 5.5v13M5.5 12h13',
  minus: 'M5.5 12h13',
  fit: 'M4.5 9V4.5H9M19.5 9V4.5H15M4.5 15v4.5H9M19.5 15v4.5H15',
  help: 'M12 12v4.5M12 8.5v.01M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17z',
} as const;
function Ic({ name }: { name: keyof typeof ICON_PATH }): ReactElement {
  return (
    <svg className="gn-ic" viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" focusable="false">
      <path d={ICON_PATH[name]} />
    </svg>
  );
}

/** Number for the interface language (decimal comma in French), one decimal. */
function fmt(x: number): string {
  const lang = typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en';
  try {
    return new Intl.NumberFormat(lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(Number(x.toFixed(1)) + 0);
  } catch {
    return (Number(x.toFixed(1)) + 0).toFixed(1);
  }
}

interface Reading {
  alt: number;
  az: number;
  /** Shadow of the nodus on the plate, drawing axes, mm; null when there is none. */
  shadow: { x: number; y: number } | null;
  kind: 'lit' | 'behind' | 'night';
}

function reading(sc: SceneDescription): Reading {
  const alt = Number(Math.abs(sc.sunAltitudeDeg).toFixed(1));
  const az = Number(sc.sunAzimuthDeg.toFixed(1));
  if (sc.sunAltitudeDeg <= 0) return { alt, az, shadow: null, kind: 'night' };
  if (!sc.sunlit || !sc.shadowTip) return { alt, az, shadow: null, kind: 'behind' };
  const { U, V } = sc.frame;
  const p = sc.shadowTip;
  return {
    alt,
    az,
    shadow: { x: Number((p[0] * U[0] + p[1] * U[1] + p[2] * U[2]).toFixed(1)), y: Number((p[0] * V[0] + p[1] * V[1] + p[2] * V[2]).toFixed(1)) },
    kind: 'lit',
  };
}

/** The sentence read by screen readers (and shown as text when there is no WebGL). */
function stateText(r: Reading, t: TFunction): string {
  // The numbers are formatted here for the interface language (decimal comma in French).
  if (r.kind === 'night') return t('view3d.state.night', { altitude: fmt(r.alt) });
  if (r.kind === 'behind') return t('view3d.state.behind', { altitude: fmt(r.alt) });
  return t('view3d.state.lit', { altitude: fmt(r.alt), azimuth: fmt(r.az), x: fmt(r.shadow!.x), y: fmt(r.shadow!.y) });
}

function Readout({ label, value, live }: { label: string; value: string; live?: boolean }): ReactElement {
  return (
    <div className={live ? 'gn-readout is-live' : 'gn-readout'}>
      <dt>{label}</dt>
      <dd className="gn-mono">{value}</dd>
    </div>
  );
}

/** Label and value pairs of the Sun and of the shadow of the nodus. Hidden from assistive technology: the sentence next to it says the same. */
function Readouts({ r, t }: { r: Reading; t: TFunction }): ReactElement {
  return (
    <dl className="gn-readouts v3d-readouts" aria-hidden="true" data-testid="view3d-readouts" data-kind={r.kind}>
      <Readout label={t('view3d.readout.altitude')} value={`${r.kind === 'night' ? '-' : ''}${fmt(r.alt)}°`} />
      <Readout label={t('view3d.readout.azimuth')} value={`${fmt(r.az)}°`} />
      {r.shadow ? (
        <>
          <Readout live label={t('view3d.readout.shadowX')} value={`${fmt(r.shadow.x)} mm`} />
          <Readout live label={t('view3d.readout.shadowY')} value={`${fmt(r.shadow.y)} mm`} />
        </>
      ) : (
        <Readout label={t('view3d.readout.shadow')} value={r.kind === 'night' ? t('view3d.readout.night') : t('view3d.readout.behind')} />
      )}
    </dl>
  );
}

export function View3D({ doc, instantMs, t, markers = true, hiddenLayers }: View3DProps): ReactElement {
  const id = useId();
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [status, setStatus] = useState<Status>('checking');
  const [attempt, setAttempt] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const description = useMemo(() => sceneDescription(doc, instantMs), [doc, instantMs]);
  const read = useMemo(() => reading(description), [description]);
  const latest = useRef({ description, markers, hiddenLayers });
  latest.current = { description, markers, hiddenLayers };

  // Create the engine once WebGL is known to work; three.js is fetched by this dynamic import only.
  useEffect(() => {
    if (!webglAvailable()) {
      setStatus('unavailable');
      return undefined;
    }
    let cancelled = false;
    setStatus('loading');
    void import('./engine.ts')
      .then((m) => {
        const host = hostRef.current;
        if (cancelled || !host) return;
        const engine = m.createEngine(host, { markers: latest.current.markers, onContextLost: () => setStatus('lost') });
        engineRef.current = engine;
        engine.setHiddenLayers(latest.current.hiddenLayers ?? []);
        engine.setScene(latest.current.description);
        const w = window as unknown as { __adlucem3d?: Engine };
        w.__adlucem3d = engine; // read by the end-to-end checks; harmless in production
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
      const e = engineRef.current;
      engineRef.current = null;
      if (e) {
        const w = window as unknown as { __adlucem3d?: Engine };
        if (w.__adlucem3d === e) delete w.__adlucem3d;
        e.dispose();
      }
    };
  }, [attempt]);

  useEffect(() => {
    engineRef.current?.setScene(description);
  }, [description, status]);

  // The colours of the scene are tokens of the page: when the theme changes (data-theme on the root) they are read again.
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return undefined;
    const mo = new MutationObserver(() => engineRef.current?.refreshTheme());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    engineRef.current?.setMarkers(markers);
  }, [markers]);

  const hiddenKey = (hiddenLayers ?? []).join(',');
  useEffect(() => {
    engineRef.current?.setHiddenLayers(hiddenKey === '' ? [] : hiddenKey.split(','));
  }, [hiddenKey, status]);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && helpOpen) {
      setHelpOpen(false);
      e.preventDefault();
      return;
    }
    const eng = engineRef.current;
    if (!eng) return;
    const step = e.shiftKey ? 40 : 15;
    switch (e.key) {
      case 'ArrowLeft': eng.rotate(-step, 0); break;
      case 'ArrowRight': eng.rotate(step, 0); break;
      case 'ArrowUp': eng.rotate(0, -step); break;
      case 'ArrowDown': eng.rotate(0, step); break;
      case '+': case '=': eng.zoom(0.85); break;
      case '-': case '_': eng.zoom(1 / 0.85); break;
      case '0': case 'Home': eng.resetView(); break;
      default: return;
    }
    e.preventDefault();
  }, [helpOpen]);

  const unavailable = status === 'unavailable' || status === 'error' || status === 'lost';
  const message = status === 'unavailable' ? t('view3d.noWebgl') : status === 'lost' ? t('view3d.contextLost') : status === 'error' ? t('view3d.error') : status === 'loading' || status === 'checking' ? t('view3d.loading') : '';
  const helpId = `${id}-help`;

  return (
    <section aria-label={t('view3d.title')} data-testid="view3d" data-status={status} className="v3d">
      {unavailable ? (
        <div role="status" data-testid="view3d-fallback" className="gn-callout v3d-fallback">
          <svg className="gn-ic" viewBox="0 0 24 24" width={18} height={18} aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.01" /></svg>
          <div>{message}</div>
        </div>
      ) : (
        <div
          role="group"
          aria-label={t('view3d.region')}
          aria-describedby={helpId}
          tabIndex={0}
          onKeyDown={onKeyDown}
          className="v3d-stage"
        >
          <div ref={hostRef} role="img" aria-label={t('view3d.canvas')} className="v3d-canvas" />
          {status !== 'ready' ? (
            <p role="status" className="gn-chip v3d-status">
              <span className="gn-skeleton v3d-pulse" aria-hidden="true" />
              {message}
            </p>
          ) : null}
          <div className="gn-group v3d-tools" role="group" aria-label={t('view3d.tools')}>
            <button type="button" className="gn-btn gn-btn--sm gn-btn--icon" aria-label={t('view3d.zoomOut')} title={t('view3d.zoomOut')} onClick={() => engineRef.current?.zoom(1 / 0.85)}><Ic name="minus" /></button>
            <button type="button" className="gn-btn gn-btn--sm gn-btn--icon" aria-label={t('view3d.zoomIn')} title={t('view3d.zoomIn')} onClick={() => engineRef.current?.zoom(0.85)}><Ic name="plus" /></button>
            <span className="gn-divider" aria-hidden="true" />
            <button type="button" className="gn-btn gn-btn--sm" onClick={() => engineRef.current?.resetView()}><Ic name="fit" />{t('view3d.reset')}</button>
          </div>
          <div className="v3d-caption" data-testid="view3d-caption">
            <Readouts r={read} t={t} />
            <button
              type="button"
              className="gn-btn gn-btn--sm gn-btn--icon v3d-helpbtn"
              aria-label={t('view3d.helpToggle')}
              title={t('view3d.helpToggle')}
              aria-expanded={helpOpen}
              aria-controls={helpId}
              data-testid="view3d-help-toggle"
              onClick={() => setHelpOpen((o) => !o)}
            >
              <Ic name="help" />
            </button>
            <div id={helpId} className="v3d-help gn-card" role="note" hidden={!helpOpen} data-testid="view3d-help">
              <p className="gn-hint">{t('view3d.help')}</p>
              <p className="gn-hint">{t('view3d.helpRays')}</p>
            </div>
          </div>
        </div>
      )}
      {status === 'lost' || status === 'error' ? (
        <div className="v3d-actions">
          <button type="button" className="gn-btn gn-btn--secondary" onClick={() => { setStatus('checking'); setAttempt((n) => n + 1); }}>{t('view3d.restart')}</button>
        </div>
      ) : null}
      <p
        className={unavailable ? 'gn-body v3d-state' : 'gn-sr-only'}
        aria-live="polite"
        data-testid="view3d-state"
      >
        {stateText(read, t)}
      </p>
    </section>
  );
}

export default View3D;
