import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactElement } from 'react';
import type { DialDocument } from '@adlucem/document';
import type { TFunction } from '../types.ts';
import { sceneDescription, type SceneDescription } from './scene.ts';
import { webglAvailable } from './webgl.ts';
import type { Engine } from './engine.ts';

export interface View3DProps {
  doc: DialDocument;
  instantMs: number;
  t: TFunction;
  /** Draw the kernel's shadow tip marker and the Sun. Default true. */
  markers?: boolean;
}

type Status = 'checking' | 'loading' | 'ready' | 'unavailable' | 'lost' | 'error';

const FOCUS = '#0b57d0';
const TEXT = '#1a1a1a';

const css = {
  root: { color: TEXT, background: '#ffffff', fontSize: '15px', lineHeight: 1.5, inlineSize: '100%' } satisfies CSSProperties,
  stage: { position: 'relative', inlineSize: '100%', aspectRatio: '4 / 3', minBlockSize: '280px', background: '#f3f1ea', border: '1px solid #767676', borderRadius: '6px', overflow: 'hidden' } satisfies CSSProperties,
  fallback: { margin: 0, padding: '16px', fontSize: '15px', color: TEXT, background: '#fff8e1', border: '1px solid #8a6d00', borderRadius: '6px' } satisfies CSSProperties,
  bar: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', margin: '8px 0' } satisfies CSSProperties,
  button: { font: 'inherit', fontSize: '15px', minBlockSize: '36px', paddingInline: '12px', color: TEXT, background: '#ffffff', border: '1px solid #4a4a4a', borderRadius: '6px', cursor: 'pointer' } satisfies CSSProperties,
  text: { margin: '4px 0', fontSize: '15px' } satisfies CSSProperties,
  muted: { margin: '4px 0', fontSize: '15px', color: '#4a4a4a' } satisfies CSSProperties,
};

function stateText(sc: SceneDescription, t: TFunction): string {
  const alt = Math.abs(sc.sunAltitudeDeg).toFixed(1);
  if (sc.sunAltitudeDeg <= 0) return t('view3d.state.night', { altitude: alt });
  if (!sc.sunlit || !sc.shadowTip) return t('view3d.state.behind', { altitude: alt });
  const { U, V } = sc.frame;
  const p = sc.shadowTip;
  const x = p[0] * U[0] + p[1] * U[1] + p[2] * U[2];
  const y = p[0] * V[0] + p[1] * V[1] + p[2] * V[2];
  return t('view3d.state.lit', { altitude: alt, azimuth: sc.sunAzimuthDeg.toFixed(1), x: x.toFixed(1), y: y.toFixed(1) });
}

export function View3D({ doc, instantMs, t, markers = true }: View3DProps): ReactElement {
  const id = useId();
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [status, setStatus] = useState<Status>('checking');
  const [attempt, setAttempt] = useState(0);
  const [focused, setFocused] = useState(false);
  const description = useMemo(() => sceneDescription(doc, instantMs), [doc, instantMs]);
  const latest = useRef({ description, markers });
  latest.current = { description, markers };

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

  useEffect(() => {
    engineRef.current?.setMarkers(markers);
  }, [markers]);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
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
  }, []);

  const unavailable = status === 'unavailable' || status === 'error' || status === 'lost';
  const message = status === 'unavailable' ? t('view3d.noWebgl') : status === 'lost' ? t('view3d.contextLost') : status === 'error' ? t('view3d.error') : status === 'loading' || status === 'checking' ? t('view3d.loading') : '';
  const helpId = `${id}-help`;

  return (
    <section aria-label={t('view3d.title')} data-testid="view3d" data-status={status} style={css.root}>
      {unavailable ? (
        <p role="status" data-testid="view3d-fallback" style={css.fallback}>{message}</p>
      ) : (
        <div
          role="group"
          aria-label={t('view3d.region')}
          aria-describedby={helpId}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{ ...css.stage, outline: focused ? `3px solid ${FOCUS}` : 'none', outlineOffset: '2px' }}
        >
          <div ref={hostRef} role="img" aria-label={t('view3d.canvas')} style={{ position: 'absolute', inset: 0 }} />
          {status !== 'ready' ? <p role="status" style={{ position: 'absolute', insetInlineStart: 12, insetBlockStart: 8, margin: 0, fontSize: '15px' }}>{message}</p> : null}
        </div>
      )}
      <div style={css.bar}>
        {status === 'lost' || status === 'error' ? (
          <button type="button" style={css.button} onClick={() => { setStatus('checking'); setAttempt((n) => n + 1); }}>{t('view3d.restart')}</button>
        ) : null}
        {!unavailable ? (
          <>
            <button type="button" style={css.button} onClick={() => engineRef.current?.zoom(0.85)}>{t('view3d.zoomIn')}</button>
            <button type="button" style={css.button} onClick={() => engineRef.current?.zoom(1 / 0.85)}>{t('view3d.zoomOut')}</button>
            <button type="button" style={css.button} onClick={() => engineRef.current?.resetView()}>{t('view3d.reset')}</button>
          </>
        ) : null}
      </div>
      <p id={helpId} style={css.muted}>{t('view3d.help')}</p>
      <p style={css.text} data-testid="view3d-state">{stateText(description, t)}</p>
    </section>
  );
}

export default View3D;
