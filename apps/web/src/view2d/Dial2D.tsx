import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import type { DrawingIR, Entity } from '@adlucem/drawing';
import { useT } from '../i18n/index.ts';
import { useRender, useShadow, useStore, useUi } from '../state/hooks.tsx';
import { contentBox, nearestEntity, type Box } from './geometry.ts';
import { ProvenanceCard } from './ProvenanceCard.tsx';

// Screen colours are CSS custom properties defined on :root in styles/app.css, so a theme only overrides variables. The exports never read them.
const TONE: Record<string, string> = { ink: 'var(--dial-ink)', accent: 'var(--dial-accent)', muted: 'var(--dial-muted)' };
const LAYER_COLOUR: Record<string, string> = { cut: 'var(--dial-cut)', engrave: 'var(--dial-engrave)', construction: 'var(--dial-construction)', furniture: 'var(--dial-furniture)' };
/** Analemmas share the kernel's accent tone with the declination lines; the screen gives them their own colour so the two families can be told apart. */
const ANALEMMA_COLOUR = 'var(--dial-analemma)';
/** Colour shown next to each layer name in the toolbar, which doubles as the legend of the drawing. */
const LAYER_SWATCH: Record<string, string> = { hours: 'var(--dial-ink)', declination: 'var(--dial-accent)', analemma: ANALEMMA_COLOUR, furniture: 'var(--dial-furniture)', construction: 'var(--dial-construction)', text: 'var(--dial-ink)', cut: 'var(--dial-cut)', engrave: 'var(--dial-engrave)' };
const pts = (e: { points: [number, number][] }): string => {
  let s = '';
  for (const [x, y] of e.points) s += `${+x.toFixed(3)},${+(-y).toFixed(3)} `;
  return s;
};
const colourOf = (e: Entity): string => (e.layer === 'analemma' && e.style?.tone === 'accent' ? ANALEMMA_COLOUR : (TONE[e.style?.tone ?? ''] ?? LAYER_COLOUR[e.layer] ?? TONE['ink']!));
const widthOf = (e: Entity): string => `max(${e.style?.strokeMm ?? (e.layer === 'cut' ? 0.35 : 0.25)}px, var(--minw))`;

const EntityView = memo(function EntityView({ e }: { e: Entity }) {
  const colour = colourOf(e);
  // The attribute states the colour for readers of the markup; the style property is what browsers resolve var() from.
  const common = { 'data-eid': e.id, className: `dial-e dial-layer-${e.layer}`, stroke: colour, style: { stroke: colour, strokeWidth: widthOf(e) }, strokeDasharray: e.style?.dash?.join(' ') } as const;
  if (e.type === 'polyline') {
    // A closed polyline carries its closing segment: a polygon draws it, a polyline would leave the last edge out.
    return e.closed ? <polygon {...common} fill="none" points={pts(e)} /> : <polyline {...common} fill="none" points={pts(e)} />;
  }
  if (e.type === 'circle') return <circle {...common} fill="none" cx={e.center[0]} cy={-e.center[1]} r={e.radiusMm} />;
  const anchor = e.anchor ?? 'middle';
  return (
    <text
      data-eid={e.id}
      transform={`translate(${e.position[0]} ${-e.position[1]}) rotate(${-(e.angleDeg ?? 0)})`}
      fontSize={e.heightMm}
      textAnchor={anchor}
      className={`dial-e dial-layer-${e.layer}`}
      fill={colourOf(e)}
      stroke="#fff"
      style={{ fill: colourOf(e), stroke: 'var(--dial-halo)' }}
      strokeWidth={e.heightMm * 0.24}
      strokeLinejoin="round"
      paintOrder="stroke"
      fontFamily="Helvetica, Arial, sans-serif"
    >
      {e.text}
    </text>
  );
});

/** All entities of the drawing. Memoised on the IR, so zoom, pan and the moving shadow never redraw it. */
const DialLayers = memo(function DialLayers({ ir, hidden }: { ir: DrawingIR; hidden: readonly string[] }) {
  const closedPolylines = ir.entities;
  return (
    <g className="dial-layers" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {closedPolylines.map((e) => (hidden.includes(e.layer) ? null : <EntityView key={e.id} e={e} />))}
    </g>
  );
});

const ShadowLayer = memo(function ShadowLayer({ k }: { k: number }) {
  const sh = useShadow();
  if (!sh || !sh.sunlit || !sh.shadowTipMm) return null;
  const tip = sh.shadowTipMm;
  const style = sh.styleShadowMm;
  return (
    <g className="shadow" data-testid="shadow" pointerEvents="none">
      {style ? <line x1={style.from[0]} y1={-style.from[1]} x2={style.to[0]} y2={-style.to[1]} stroke="var(--dial-shadow)" style={{ stroke: 'var(--dial-shadow)' }} strokeOpacity={0.75} strokeWidth={Math.max(1.2, 3 / k)} strokeLinecap="round" /> : null}
      <circle cx={tip[0]} cy={-tip[1]} r={Math.max(1.6, 5 / k)} fill="var(--dial-shadow)" stroke="var(--dial-shadow-halo)" style={{ fill: 'var(--dial-shadow)', stroke: 'var(--dial-shadow-halo)' }} strokeWidth={Math.max(0.3, 1 / k)} />
    </g>
  );
});

interface View {
  cx: number;
  cy: number;
  w: number;
}

function fitView(b: Box, cw: number, ch: number): View {
  const bw = Math.max(1, b[2] - b[0]) * 1.1;
  const bh = Math.max(1, b[3] - b[1]) * 1.1;
  const w = Math.max(bw, bh * (cw / Math.max(1, ch)));
  return { cx: (b[0] + b[2]) / 2, cy: -(b[1] + b[3]) / 2, w };
}

/** Another drawing to show in place of the document's dial (the instruments area). The moving shadow is not drawn for it. */
export interface DialSource {
  ir: DrawingIR;
  error: string | null;
}

export function Dial2D({ source }: { source?: DialSource } = {}) {
  const t = useT();
  const store = useStore();
  const ui = useUi();
  const rendered = useRender();
  const ir = source ? source.ir : rendered.ir;
  const info = source ? null : rendered.info;
  const error = source ? source.error : rendered.error;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 640, h: 560 });
  const [manual, setManual] = useState<View | null>(null);
  const [hover, setHover] = useState<Entity | null>(null);
  const [inspectIndex, setInspectIndex] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; view: View } | null>(null);

  const box = useMemo(() => contentBox(ir), [ir]);
  const view = manual ?? fitView(box, size.w, size.h);
  const h = view.w * (size.h / Math.max(1, size.w));
  const k = size.w / view.w; // pixels per mm
  const minw = 1.3 / k;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zoomAt = useCallback(
    (factor: number, px?: number, py?: number) => {
      setManual((cur) => {
        const v = cur ?? fitView(box, size.w, size.h);
        const nw = Math.min(100000, Math.max(5, v.w / factor));
        const fx = px === undefined ? 0.5 : px / size.w;
        const fy = py === undefined ? 0.5 : py / size.h;
        const hh = v.w * (size.h / size.w);
        const wx = v.cx - v.w / 2 + fx * v.w;
        const wy = v.cy - hh / 2 + fy * hh;
        const nh = nw * (size.h / size.w);
        return { w: nw, cx: wx - fx * nw + nw / 2, cy: wy - fy * nh + nh / 2 };
      });
    },
    [box, size.w, size.h],
  );

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const panBy = (dxPx: number, dyPx: number): void => {
    setManual((cur) => {
      const v = cur ?? fitView(box, size.w, size.h);
      return { ...v, cx: v.cx - dxPx / k, cy: v.cy - dyPx / k };
    });
  };

  const visible = useMemo(() => ir.entities.filter((e) => !ui.hiddenLayers.includes(e.layer)), [ir, ui.hiddenLayers]);
  const inspectable = useMemo(() => visible.filter((e) => e.layer !== 'cut' || e.provenance.label !== ''), [visible]);

  const toWorld = (clientX: number, clientY: number): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    const x = view.cx - view.w / 2 + ((clientX - r.left) / r.width) * view.w;
    const y = -(view.cy - h / 2 + ((clientY - r.top) / r.height) * h);
    return [x, y];
  };

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>): void => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, view };
  };
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>): void => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      setManual({ ...d.view, cx: d.view.cx - dx / k, cy: d.view.cy - dy / k });
      return;
    }
    const [x, y] = toWorld(e.clientX, e.clientY);
    const near = nearestEntity(visible, x, y, 6 / k);
    setHover((cur) => (cur === near ? cur : near));
  };
  const onPointerUp = (e: RPointerEvent<SVGSVGElement>): void => {
    drag.current = null;
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const step = 40;
    switch (e.key) {
      case 'ArrowLeft': panBy(step, 0); break;
      case 'ArrowRight': panBy(-step, 0); break;
      case 'ArrowUp': panBy(0, step); break;
      case 'ArrowDown': panBy(0, -step); break;
      case '+': case '=': zoomAt(1.25); break;
      case '-': case '_': zoomAt(1 / 1.25); break;
      case '0': setManual(null); break;
      default: return;
    }
    e.preventDefault();
  };

  const stepInspect = (dir: 1 | -1): void => {
    if (inspectable.length === 0) return;
    setInspectIndex((cur) => (cur === null ? (dir === 1 ? 0 : inspectable.length - 1) : (cur + dir + inspectable.length) % inspectable.length));
  };
  const inspected = inspectIndex !== null ? (inspectable[inspectIndex % Math.max(1, inspectable.length)] ?? null) : null;
  const shown = hover ?? inspected;

  const layersPresent = useMemo(() => [...new Set(ir.entities.map((e) => e.layer))], [ir]);

  return (
    <section className="view2d" aria-label={t('view.dial')}>
      <div className="toolbar" role="toolbar" aria-label={t('view.toolbar')}>
        <button type="button" onClick={() => zoomAt(1.25)} aria-label={t('view.zoomIn')}>+</button>
        <button type="button" onClick={() => zoomAt(1 / 1.25)} aria-label={t('view.zoomOut')}>-</button>
        <button type="button" onClick={() => setManual(null)}>{t('view.fit')}</button>
        <span className="sep" aria-hidden="true" />
        <button type="button" onClick={() => stepInspect(-1)}>{t('view.prevLine')}</button>
        <button type="button" onClick={() => stepInspect(1)}>{t('view.nextLine')}</button>
        <fieldset className="layers">
          <legend>{t('view.layers')}</legend>
          {layersPresent.map((l) => (
            <label key={l} className="inline">
              <input type="checkbox" checked={!ui.hiddenLayers.includes(l)} onChange={() => store.toggleLayer(l)} />
              <span className="swatch" style={{ background: LAYER_SWATCH[l] ?? 'var(--dial-ink)' }} aria-hidden="true" />
              {t(`layer.${l}`)}
            </label>
          ))}
        </fieldset>
      </div>
      <div className="canvas" ref={wrapRef} tabIndex={0} role="group" aria-label={t('view.canvasHelp')} onKeyDown={onKey}>
        {error ? (
          <p className="render-error" role="alert">
            {t('view.renderError', { message: error })}
          </p>
        ) : null}
        <svg
          ref={svgRef}
          data-testid="dial"
          role="img"
          aria-label={t('view.dialDescription')}
          viewBox={`${view.cx - view.w / 2} ${view.cy - h / 2} ${view.w} ${h}`}
          preserveAspectRatio="xMidYMid meet"
          style={{ ['--minw' as string]: `${minw}px` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => setHover(null)}
        >
          <DialLayers ir={ir} hidden={ui.hiddenLayers} />
          {shown ? <HighlightView e={shown} minw={minw} /> : null}
          {source ? null : <ShadowLayer k={k} />}
        </svg>
        {shown ? <ProvenanceCard entity={shown} /> : null}
      </div>
      {info && info.centreMm === null ? (
        <p className="field-help" role="status" data-testid="no-centre-note">
          {t('view.noCentre')}
        </p>
      ) : null}
    </section>
  );
}

function HighlightView({ e, minw }: { e: Entity; minw: number }) {
  const common = { stroke: 'var(--dial-highlight)', style: { stroke: 'var(--dial-highlight)' }, strokeOpacity: 0.5, strokeWidth: minw * 3.2, fill: 'none', pointerEvents: 'none' as const };
  if (e.type === 'polyline') return e.closed ? <polygon {...common} points={pts(e)} /> : <polyline {...common} points={pts(e)} />;
  if (e.type === 'circle') return <circle {...common} cx={e.center[0]} cy={-e.center[1]} r={e.radiusMm} />;
  return <circle {...common} cx={e.position[0]} cy={-e.position[1]} r={e.heightMm} />;
}
