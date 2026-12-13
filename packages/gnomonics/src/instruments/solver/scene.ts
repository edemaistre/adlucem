/** Test-only synthetic scenes: random places, planes and observation sets, tips from the independent ray cast. */
import { sunDirectionEnu } from '@adlucem/astro';
import type { SolverObservation } from './types.ts';
import { buildPlane, castTip, engineSun, gauss, type Vec } from './oracle.ts';

const D2R = Math.PI / 180;
const MS_DAY = 86_400_000;

export interface Scene {
  latitudeDeg: number;
  longitudeDeg: number;
  normalAzimuthDeg: number;
  tiltDeg: number;
  heightMm: number;
  instants: number[];
  /** Noise-free tips from the ray cast. */
  tips: [number, number][];
}

export interface SceneOptions {
  nObs: number;
  minSpanHours: number;
  maxSpanHours?: number;
  tipMin: number;
  tipMax: number;
  tiltRange: [number, number];
  sun: 'kernel' | 'engine';
}

/** Draws a scene with `nObs` lit observations on one day whose tips are all within [tipMin, tipMax]; null when the draw fails. */
export function drawScene(rand: () => number, o: SceneOptions): Scene | null {
  const lat = -60 + 125 * rand();
  const lon = -180 + 360 * rand();
  const A = 360 * rand();
  const tau = o.tiltRange[0] + (o.tiltRange[1] - o.tiltRange[0]) * rand();
  const h = 60 + 240 * rand();
  const plane = buildPlane(A, tau);
  const day = Math.floor(rand() * 365);
  const noon = Date.UTC(2026, 0, 1) + day * MS_DAY + (12 - lon / 15) * 3_600_000 - 0;
  const cands: { t: number; tip: [number, number] }[] = [];
  for (let k = -36; k <= 36; k++) {
    const t = Math.round(noon + k * 20 * 60_000);
    const s: Vec = o.sun === 'kernel' ? (sunDirectionEnu(t, lat * D2R, lon * D2R) as Vec) : engineSun(t, lat, lon);
    if (s[2] < 0.1) continue;
    const tip = castTip(plane, s, h);
    if (!tip) continue;
    const len = Math.hypot(tip[0], tip[1]);
    if (len < o.tipMin || len > o.tipMax) continue;
    cands.push({ t, tip });
  }
  if (cands.length < o.nObs) return null;
  for (let attempt = 0; attempt < 40; attempt++) {
    const idx = new Set<number>();
    while (idx.size < o.nObs) idx.add(Math.floor(rand() * cands.length));
    const pick = [...idx].sort((a, b) => a - b).map((i) => cands[i]!);
    const span = (pick[pick.length - 1]!.t - pick[0]!.t) / 3_600_000;
    if (span >= o.minSpanHours && span <= (o.maxSpanHours ?? 24)) {
      return { latitudeDeg: lat, longitudeDeg: lon, normalAzimuthDeg: A, tiltDeg: tau, heightMm: h, instants: pick.map((p) => p.t), tips: pick.map((p) => p.tip) };
    }
  }
  return null;
}

export function observationsOf(sc: Scene, rand: (() => number) | null, sigmaMm: number, giveSigma = true): SolverObservation[] {
  return sc.instants.map((t, i) => {
    const tip = sc.tips[i]!;
    const nx = rand && sigmaMm > 0 ? sigmaMm * gauss(rand) : 0;
    const ny = rand && sigmaMm > 0 ? sigmaMm * gauss(rand) : 0;
    const ob: SolverObservation = { instantMs: t, xMm: tip[0] + nx, yMm: tip[1] + ny };
    if (giveSigma && sigmaMm > 0) ob.sigmaMm = sigmaMm;
    return ob;
  });
}
