/** Drawing IR of the solver (millimetres, y up, plane axes u and v) and the shadow simulation for an estimated plane. */
import { sunDirectionEnu, sunHourAngleRad } from '@adlucem/astro';
import type { DrawingIR, Entity, Layer, Provenance } from '@adlucem/drawing';
import { LIT_EPS, isSunlit, planeFrame, toPlane } from '../../frames.ts';
import { shadowPoint } from '../../general.ts';
import { D2R, R2D, dot, type V3 } from '../../vec.ts';
import { solveOrientation, observationSuns } from './solve.ts';
import type { SolverParams, SolverShadowState, SolverSuccess } from './types.ts';

const MS_DAY = 86_400_000;

const iso = (ms: number): string => new Date(ms).toISOString();
const hhmm = (ms: number): string => iso(ms).slice(11, 16);
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Shadow state of the gnomon on a plane of known orientation at an instant (pure: the instant is an argument). */
export function simulateSolver(place: { latitudeDeg: number; longitudeDeg: number }, plane: { normalAzimuthDeg: number; tiltDeg: number }, heightMm: number, instantMs: number): SolverShadowState {
  const lat = place.latitudeDeg * D2R;
  const lon = place.longitudeDeg * D2R;
  const s = sunDirectionEnu(instantMs, lat, lon);
  const frame = planeFrame({ normalAzimuthDeg: plane.normalAzimuthDeg, tiltDeg: plane.tiltDeg, rotationDeg: 0 });
  const lit = isSunlit(frame, s);
  const axis: V3 = [0, Math.cos(lat), Math.sin(lat)];
  const tip = lit ? shadowPoint([0, 0, heightMm], toPlane(frame, s)) : null;
  return {
    instantMs,
    sunlit: lit,
    sunAzimuthDeg: ((Math.atan2(s[0], s[1]) * R2D) % 360 + 360) % 360,
    sunAltitudeDeg: Math.asin(Math.max(-1, Math.min(1, s[2]))) * R2D,
    hourAngleDeg: sunHourAngleRad(instantMs, lon) * R2D,
    declinationDeg: Math.asin(Math.max(-1, Math.min(1, dot(s, axis)))) * R2D,
    shadowTipMm: tip ? [tip[0], tip[1]] : null,
  };
}

/** Fixed layer set of the IR, in order. */
export const SOLVER_LAYERS: Layer[] = ['hours', 'declination', 'analemma', 'furniture', 'construction', 'text', 'cut', 'engrave'];

/**
 * Drawing of a solved orientation on the plane's own axes (the sheet the observer works on):
 * cut: sheet border; furniture: gnomon foot and the u and v axes; engrave: observed tips;
 * hours: predicted tips at the observed instants; construction: residual segments (observed to predicted);
 * declination: predicted shadow path through each observed UTC day; analemma: predicted tip at the first observed
 * UTC time of day over a year; text: labels and the estimate.
 * Invalid input gives a one-line IR with the error text (never throws).
 */
export function renderSolver(params: SolverParams): DrawingIR {
  const res = solveOrientation(params);
  if (!res.ok) {
    const ents: Entity[] = res.errors.slice(0, 12).map((e, i) => ({
      id: `solver-error-${i}`,
      type: 'text',
      layer: 'text',
      provenance: { kind: 'solverError', label: `Input problem: ${e.field || 'parameters'}` },
      position: [0, -8 * i],
      text: `${e.field || 'parameters'}: ${e.message}`,
      heightMm: 5,
      anchor: 'start',
    }));
    return { version: 1, bounds: [0, -100, 400, 20], entities: ents };
  }
  return drawSolution(params, res);
}

function drawSolution(params: SolverParams, res: SolverSuccess): DrawingIR {
  const margin = params.drawing?.marginMm ?? 40;
  const stepMin = params.drawing?.dayPathStepMinutes ?? 10;
  const { suns } = observationSuns(params);
  const est = res.estimate;
  const frame = planeFrame({ normalAzimuthDeg: est.normalAzimuthDeg, tiltDeg: est.tiltDeg, rotationDeg: 0 });
  const lat = params.place.latitudeDeg * D2R;
  const lon = params.place.longitudeDeg * D2R;
  const axis: V3 = [0, Math.cos(lat), Math.sin(lat)];
  const pts: [number, number][] = [[0, 0]];
  for (const o of params.observations) pts.push([o.xMm, o.yMm]);
  for (const r of res.residuals) pts.push([r.predictedXMm, r.predictedYMm]);
  let minX = Math.min(...pts.map((p) => p[0]));
  let maxX = Math.max(...pts.map((p) => p[0]));
  let minY = Math.min(...pts.map((p) => p[1]));
  let maxY = Math.max(...pts.map((p) => p[1]));
  const ext = Math.max(maxX - minX, maxY - minY, 100);
  minX -= margin;
  minY -= margin;
  maxX += margin;
  maxY += margin;
  const reach = 6 * ext;
  const ents: Entity[] = [];
  const add = (e: Entity): void => {
    ents.push(e);
  };
  const prov = (p: Provenance): Provenance => p;

  add({ id: 'solver-sheet', type: 'polyline', layer: 'cut', provenance: prov({ kind: 'sheet', label: 'Sheet border' }), points: [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]], closed: true, style: { strokeMm: 0.3, tone: 'ink' } });
  add({ id: 'solver-foot', type: 'circle', layer: 'furniture', provenance: prov({ kind: 'gnomonFoot', label: `Gnomon foot, height ${r3(est.heightMm)} mm` }), center: [0, 0], radiusMm: 3, style: { strokeMm: 0.4, tone: 'ink' } });
  const axLen = Math.max(20, 0.25 * ext);
  add({ id: 'solver-axis-u', type: 'polyline', layer: 'furniture', provenance: prov({ kind: 'axis', label: 'u axis: horizontal line in the plane, to the right' }), points: [[0, 0], [axLen, 0]], style: { strokeMm: 0.3, tone: 'muted', dash: [4, 2] } });
  add({ id: 'solver-axis-v', type: 'polyline', layer: 'furniture', provenance: prov({ kind: 'axis', label: 'v axis: steepest ascent in the plane' }), points: [[0, 0], [0, axLen]], style: { strokeMm: 0.3, tone: 'muted', dash: [4, 2] } });
  add({ id: 'solver-axis-u-label', type: 'text', layer: 'text', provenance: prov({ kind: 'axisLabel', label: 'u axis label' }), position: [axLen + 2, -2], text: 'u', heightMm: 5, anchor: 'start' });
  add({ id: 'solver-axis-v-label', type: 'text', layer: 'text', provenance: prov({ kind: 'axisLabel', label: 'v axis label' }), position: [2, axLen + 2], text: 'v', heightMm: 5, anchor: 'start' });

  params.observations.forEach((o, i) => {
    const r = res.residuals[i]!;
    const s = suns[i] as V3;
    const dec = Math.asin(Math.max(-1, Math.min(1, dot(s, axis)))) * R2D;
    const H = sunHourAngleRad(o.instantMs, lon) * R2D;
    const common = { dateIso: iso(o.instantMs), hourAngleDeg: H, declinationDeg: dec };
    const tone = r.outlier ? 'accent' : 'ink';
    const k = 1.5;
    add({ id: `solver-obs-${i}-a`, type: 'polyline', layer: 'engrave', provenance: prov({ kind: 'observedTip', label: `Observed tip ${i + 1} at ${hhmm(o.instantMs)} UTC`, ...common }), points: [[o.xMm - k, o.yMm - k], [o.xMm + k, o.yMm + k]], style: { strokeMm: 0.3, tone } });
    add({ id: `solver-obs-${i}-b`, type: 'polyline', layer: 'engrave', provenance: prov({ kind: 'observedTip', label: `Observed tip ${i + 1} at ${hhmm(o.instantMs)} UTC`, ...common }), points: [[o.xMm - k, o.yMm + k], [o.xMm + k, o.yMm - k]], style: { strokeMm: 0.3, tone } });
    add({ id: `solver-pred-${i}`, type: 'circle', layer: 'hours', provenance: prov({ kind: 'predictedTip', label: `Predicted tip ${i + 1} at ${hhmm(o.instantMs)} UTC`, reads: 'nodus', family: 'observation', ...common }), center: [r.predictedXMm, r.predictedYMm], radiusMm: 2.5, style: { strokeMm: 0.3, tone: 'accent' } });
    add({ id: `solver-res-${i}`, type: 'polyline', layer: 'construction', provenance: prov({ kind: 'residual', label: `Residual ${i + 1}: ${r3(r.normMm)} mm${r.outlier ? ' (outlier)' : ''}`, ...common }), points: [[o.xMm, o.yMm], [r.predictedXMm, r.predictedYMm]], style: { strokeMm: 0.25, tone: r.outlier ? 'accent' : 'muted' } });
    add({ id: `solver-label-${i}`, type: 'text', layer: 'text', provenance: prov({ kind: 'tipLabel', label: `Label of observation ${i + 1}`, ...common }), position: [o.xMm + 3, o.yMm + 3], text: `${i + 1} ${hhmm(o.instantMs)}`, heightMm: 4, anchor: 'start' });
  });

  // predicted day path through each observed UTC day
  const days = [...new Set(params.observations.map((o) => Math.floor(o.instantMs / MS_DAY)))].sort((a, b) => a - b).slice(0, 6);
  for (const day of days) {
    const t0 = day * MS_DAY;
    let seg: [number, number][] = [];
    let segNo = 0;
    const flush = (): void => {
      if (seg.length >= 2) {
        const noonDec = Math.asin(Math.max(-1, Math.min(1, dot(sunDirectionEnu(t0 + 12 * 3_600_000, lat, lon), axis)))) * R2D;
        add({ id: `solver-day-${day}-${segNo++}`, type: 'polyline', layer: 'declination', provenance: prov({ kind: 'shadowDayPath', label: `Predicted shadow path on ${iso(t0).slice(0, 10)}`, reads: 'nodus', family: 'declination', dateIso: iso(t0).slice(0, 10), declinationDeg: noonDec }), points: seg, style: { strokeMm: 0.25, tone: 'accent' } });
      }
      seg = [];
    };
    for (let m = 0; m <= 1440; m += stepMin) {
      const s = sunDirectionEnu(t0 + m * 60_000, lat, lon);
      const sp = toPlane(frame, s);
      const lit = s[2] > 0 && sp[2] > 1e-3;
      const tip = lit ? shadowPoint([0, 0, est.heightMm], sp) : null;
      if (tip && Math.hypot(tip[0], tip[1]) <= reach) seg.push([tip[0], tip[1]]);
      else flush();
    }
    flush();
  }

  // tip at the first observed UTC time of day over one year (an analemma-like figure)
  {
    const first = params.observations[0]!;
    let seg: [number, number][] = [];
    let segNo = 0;
    const flush = (): void => {
      if (seg.length >= 2) add({ id: `solver-analemma-${segNo++}`, type: 'polyline', layer: 'analemma', provenance: prov({ kind: 'tipAnalemma', label: `Predicted tip at ${hhmm(first.instantMs)} UTC through the year`, reads: 'nodus', family: 'analemma', branch: 'full' }), points: seg, style: { strokeMm: 0.25, tone: 'muted' } });
      seg = [];
    };
    for (let d = 0; d < 366; d += 3) {
      const s = sunDirectionEnu(first.instantMs + d * MS_DAY, lat, lon);
      const sp = toPlane(frame, s);
      const tip = s[2] > 0 && sp[2] > Math.max(1e-3, LIT_EPS) ? shadowPoint([0, 0, est.heightMm], sp) : null;
      if (tip && Math.hypot(tip[0], tip[1]) <= reach) seg.push([tip[0], tip[1]]);
      else flush();
    }
    flush();
  }

  const se = res.standardErrors;
  const fmt = (x: number): string => x.toFixed(2);
  const lines = [
    `Normal azimuth ${fmt(est.normalAzimuthDeg)} deg${se ? ` (+/- ${fmt(se.normalAzimuthDeg)})` : ''}, tilt ${fmt(est.tiltDeg)} deg${se ? ` (+/- ${fmt(se.tiltDeg)})` : ''}`,
    ...(res.wall ? [`Wall declination ${fmt(res.wall.declinationDeg)} deg, reclination ${fmt(res.wall.reclinationDeg)} deg`] : []),
    `Gnomon height ${r3(est.heightMm)} mm${res.heightEstimated ? ' (estimated)' : ''}, rms residual ${r3(res.rmsResidualMm)} mm`,
  ];
  lines.forEach((t, i) => add({ id: `solver-title-${i}`, type: 'text', layer: 'text', provenance: prov({ kind: 'estimateSummary', label: 'Orientation estimate' }), position: [minX + 4, maxY - 8 - 7 * i], text: t, heightMm: 4.5, anchor: 'start' }));

  return { version: 1, bounds: [r3(minX), r3(minY), r3(maxX), r3(maxY)], entities: ents };
}
