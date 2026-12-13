import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import type { DrawingIR, Entity } from '@adlucem/drawing';
import { Button } from '../components/Button.tsx';
import { LayerToggle } from '../components/LayerToggle.tsx';
import { Icon } from '../components/icons.tsx';
import { ToolGroup } from '../components/ToolGroup.tsx';
import { Tooltip } from '../components/Tooltip.tsx';
import { useLocale, useT } from '../i18n/index.ts';
import { fmtNum } from '../state/format.ts';
import { StageTools, useRender, useShadow, useStore, useUi } from '../state/hooks.tsx';
import { contentBox, nearestEntity, type Box } from './geometry.ts';
import { ProvenanceCard } from './ProvenanceCard.tsx';
import { entityLabel } from './provenanceLabel.ts';

/**
 * Screen styling of the drawing: every stroke and fill comes from the d-* classes of the design system (styles/components.css),
 * which read the --d-* tokens, so the theme changes the drawing without a render. Widths are in drawing units (millimetres) and scale
 * with the zoom; dial.css raises them to a floor of 1.3 screen pixels (--minw). The exports (SVG, PDF, DXF) never read any of this:
 * they take their colours and widths from the IR and the exporters.
 */
const classOf = (e: Entity): string => {
  switch (e.layer) {
    case 'cut': return e.type === 'polyline' && !e.closed ? 'd-cut dial-open' : 'd-cut';
    case 'engrave': return 'd-engrave';
    // Whole hours are the ink lines; half hours, quarters and the other-place noon are the light subdivisions.
    case 'hours': return e.style?.tone === 'muted' || (e.style?.strokeMm !== undefined && e.style.strokeMm < 0.3) ? 'd-half' : 'd-hour';
    case 'declination': return 'd-decl';
    // Analemmas share the kernel's accent tone with the declination curves; a dotted pattern tells the two families apart without a new colour.
    case 'analemma': return 'd-decl dial-analemma';
    case 'construction': return 'd-mark';
    case 'furniture': return e.style?.tone === 'muted' ? 'd-mark' : 'd-hour';
    case 'text': return 'd-text';
    default: return 'd-hour';
  }
};
/** Token shown next to each layer name under the sheet, which doubles as the legend of the drawing. */
const LAYER_SWATCH: Record<string, string> = { hours: 'var(--d-hour)', declination: 'var(--d-decl)', analemma: 'var(--d-decl)', furniture: 'var(--d-hour)', construction: 'var(--d-mark)', text: 'var(--d-text)', cut: 'var(--d-cut)', engrave: 'var(--d-engrave)' };
const pts = (e: { points: [number, number][] }): string => {
  let s = '';
  for (const [x, y] of e.points) s += `${+x.toFixed(3)},${+(-y).toFixed(3)} `;
  return s;
};

const EntityView = memo(function EntityView({ e }: { e: Entity }) {
  const cls = `dial-e dial-layer-${e.layer} ${classOf(e)}`;
  const common = { 'data-eid': e.id, className: cls, strokeDasharray: e.style?.dash?.join(' ') } as const;
  if (e.type === 'polyline') {
    // A closed polyline carries its closing segment: a polygon draws it, a polyline would leave the last edge out.
    return e.closed ? <polygon {...common} points={pts(e)} /> : <polyline {...common} points={pts(e)} />;
  }
  if (e.type === 'circle') return <circle {...common} cx={e.center[0]} cy={-e.center[1]} r={e.radiusMm} />;
  return (
    <text
      data-eid={e.id}
      transform={`translate(${e.position[0]} ${-e.position[1]}) rotate(${-(e.angleDeg ?? 0)})`}
      className={cls}
      // The size and the anchor come from the IR; the class carries the colours and the paper halo (paint-order stroke).
      style={{ fontSize: e.heightMm, textAnchor: e.anchor ?? 'middle' }}
      paintOrder="stroke"
      strokeLinejoin="round"
    >
      {e.text}
    </text>
  );
});

/** All entities of the drawing. Memoised on the IR, so zoom, pan and the moving shadow never redraw it. */
const DialLayers = memo(function DialLayers({ ir, hidden }: { ir: DrawingIR; hidden: readonly string[] }) {
  // The cut outline is filled with the paper colour: it is drawn first so that it never covers a line.
  const shown = ir.entities.filter((e) => !hidden.includes(e.layer));
  const ordered = [...shown.filter((e) => e.layer === 'cut'), ...shown.filter((e) => e.layer !== 'cut')];
  return (
    <g className="dial-layers" strokeLinecap="round" strokeLinejoin="round">
      {ordered.map((e) => <EntityView key={e.id} e={e} />)}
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
      {style ? <line className="d-shadow" x1={style.from[0]} y1={-style.from[1]} x2={style.to[0]} y2={-style.to[1]} /> : null}
      <circle className="d-nodus" cx={tip[0]} cy={-tip[1]} r={Math.max(1.6, 5 / k)} />
    </g>
  );
});

interface View {
  cx: number;
  cy: number;
  w: number;
}

function fitView(b: Box, cw: number, ch: number): View {
  const bw = Math.max(1, b[2] - b[0]) * 1.04;
  const bh = Math.max(1, b[3] - b[1]) * 1.04;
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
  const locale = useLocale();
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
  const fitW = fitView(box, size.w, size.h).w;
  const zoomPct = Math.round((fitW / view.w) * 100);
  const sheetW = ir.bounds[2] - ir.bounds[0];
  const sheetH = ir.bounds[3] - ir.bounds[1];
  const lineName = shown ? entityLabel(shown, t, locale) : t('dial.line.none');

  return (
    <section className={`view2d${source ? ' view2d--source' : ''}`} aria-label={t('view.dial')}>
      {/* In the shell the two groups are portalled into the right side of the 60 px drawing toolbar (StageTools) and this wrapper stays empty and hidden; alone (tests, other pages) they render here. */}
      <div className="dial-toolbar" role="toolbar" aria-label={t('view.toolbar')}>
        <StageTools>
          <ToolGroup label={t('dial.group.lines')}>
            <Tooltip label={t('view.prevLine')}>
              <Button sm iconOnly icon="left" aria-label={t('view.prevLine')} className="dial-flip" onClick={() => stepInspect(-1)} />
            </Tooltip>
            <span className="dial-linename" title={lineName} data-testid="dial-line-name">{lineName}</span>
            <Tooltip label={t('view.nextLine')}>
              <Button sm iconOnly icon="right" aria-label={t('view.nextLine')} className="dial-flip" onClick={() => stepInspect(1)} />
            </Tooltip>
          </ToolGroup>
          <ToolGroup label={t('dial.group.zoom')}>
            <Tooltip label={t('view.zoomOut')}>
              <Button sm iconOnly icon="minus" aria-label={t('view.zoomOut')} onClick={() => zoomAt(1 / 1.25)} />
            </Tooltip>
            <span className="gn-mono dial-zoomvalue" data-testid="dial-zoom" aria-live="off">{t('dial.zoom.value', { n: fmtNum(locale, zoomPct, 0) })}</span>
            <Tooltip label={t('view.zoomIn')}>
              <Button sm iconOnly icon="plus" aria-label={t('view.zoomIn')} onClick={() => zoomAt(1.25)} />
            </Tooltip>
            <span className="gn-divider dial-divider" aria-hidden="true" />
            <Button sm icon="fit" onClick={() => setManual(null)}>{t('view.fit')}</Button>
          </ToolGroup>
        </StageTools>
      </div>
      <div className="dial-stage canvas" tabIndex={0} role="group" aria-label={t('view.canvasHelp')} onKeyDown={onKey}>
        {error ? (
          <div className="render-error" role="alert">
            <Icon name="info" size={16} />
            <span>{t('view.renderError', { message: error })}</span>
          </div>
        ) : null}
        <div className="gn-sheet dial-sheet" ref={wrapRef}>
          <svg
            ref={svgRef}
            className="dial"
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
        </div>
        {shown ? <ProvenanceCard entity={shown} /> : null}
      </div>
      <div className="dial-layers-row">
        <div className="dial-layers-list" role="group" aria-label={t('view.layers')}>
          {layersPresent.map((l) => (
            <LayerToggle key={l} data-layer={l} pressed={!ui.hiddenLayers.includes(l)} onPressedChange={() => store.toggleLayer(l)} colour={LAYER_SWATCH[l] ?? 'var(--d-hour)'}>
              {t(`layer.${l}`)}
            </LayerToggle>
          ))}
        </div>
        {sheetW > 0 && sheetH > 0 ? <span className="gn-mono dial-size" data-testid="dial-size">{t('dial.sheetSize', { w: fmtNum(locale, sheetW, 0), h: fmtNum(locale, sheetH, 0) })}</span> : null}
      </div>
      {info && info.centreMm === null ? (
        <p className="gn-hint dial-note" role="status" data-testid="no-centre-note">
          {t('view.noCentre')}
        </p>
      ) : null}
    </section>
  );
}

function HighlightView({ e, minw }: { e: Entity; minw: number }) {
  // The halo of the entity under the pointer or picked by the line buttons: the focus colour, at half strength.
  const common = { className: 'dial-highlight', strokeOpacity: 0.5, strokeWidth: minw * 3.2, pointerEvents: 'none' as const };
  if (e.type === 'polyline') return e.closed ? <polygon {...common} points={pts(e)} /> : <polyline {...common} points={pts(e)} />;
  if (e.type === 'circle') return <circle {...common} cx={e.center[0]} cy={-e.center[1]} r={e.radiusMm} />;
  return <circle {...common} cx={e.position[0]} cy={-e.position[1]} r={e.heightMm} />;
}
