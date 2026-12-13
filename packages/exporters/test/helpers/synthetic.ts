import type { DrawingIR, Entity } from '@adlucem/drawing';

/** mulberry32: small seeded PRNG for tests. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const prov = (kind: string, label: string, extra: Record<string, number | string> = {}) => ({ kind, label, ...extra });

/** A dial-like drawing built in tests: outline, radial hour lines, declination curves, circles and text. Not produced by the real renderer. */
export function syntheticIr(seed = 1, size: [number, number] = [320, 220]): DrawingIR {
  const r = prng(seed);
  const [w, h] = size;
  const entities: Entity[] = [];
  entities.push({
    id: 'outline',
    type: 'polyline',
    layer: 'cut',
    closed: true,
    points: [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ],
    provenance: prov('outline', 'Plate outline'),
    style: { strokeMm: 0.1 },
  });
  for (let k = -6; k <= 6; k++) {
    const hourAngleDeg = k * 15;
    const a = ((90 - hourAngleDeg * (0.6 + 0.2 * r())) * Math.PI) / 180;
    const len = 90 + 40 * r();
    entities.push({
      id: `hour-${k}`,
      type: 'polyline',
      layer: 'hours',
      points: [
        [0, 0],
        [len * Math.cos(a), len * Math.sin(a)],
      ],
      provenance: prov('hour', `${12 + k} h apparent solar time`, { hourAngleDeg }),
      style: { strokeMm: 0.3, tone: k === 0 ? 'accent' : 'ink' },
    });
  }
  for (let d = 0; d < 3; d++) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 30; i++) pts.push([-120 + 8 * i + 3 * r(), 20 * d - 40 + 25 * Math.sin(i / 5 + d) + r()]);
    entities.push({
      id: `decl-${d}`,
      type: 'polyline',
      layer: 'declination',
      points: pts,
      provenance: prov('declination', `Declination ${d}`, { declinationDeg: -23.44 + d * 23.44 }),
      style: { strokeMm: 0.2, dash: [2, 1, 0.5, 1], tone: 'muted' },
    });
  }
  entities.push({ id: 'ring', type: 'circle', layer: 'furniture', center: [0, 0], radiusMm: 95, provenance: prov('ring', 'Ring'), style: { strokeMm: 0.25 } });
  entities.push({ id: 'dot', type: 'circle', layer: 'construction', center: [12.3456, -7.8912], radiusMm: 1.5, provenance: prov('pivot', 'Pivot'), style: { strokeMm: 0.15 } });
  entities.push({ id: 'num-12', type: 'text', layer: 'text', position: [0, 100], text: 'XII', heightMm: 8, anchor: 'middle', provenance: prov('numeral', '12 h') });
  entities.push({ id: 'motto', type: 'text', layer: 'text', position: [-100, -95], text: 'Tempus fugit & <more> "quoted" \'apos\' (par\\en) 45° éàü €', heightMm: 5, angleDeg: 12.5, provenance: prov('motto', 'Motto') });
  entities.push({ id: 'engr', type: 'text', layer: 'engrave', position: [100, -95], text: 'Lat 45.7600', heightMm: 3.5, anchor: 'end', angleDeg: -30, provenance: prov('label', 'Latitude') });
  return { version: 1, bounds: [-w / 2, -h / 2, w / 2, h / 2], entities };
}
