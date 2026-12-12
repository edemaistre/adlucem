/**
 * Prints the Gate 1 measurements from the stored Horizons fixtures: pnpm exec tsx tools/validation/scripts/gate1-report.ts
 * The same functions back the *.gate.test.ts files, so the numbers here are the ones in docs/gates/GATE-1.md.
 */
import { geocentricStats, eotStats, topocentricStats, riseSetStats, seasonStats } from '../src/gate1-stats.ts';

const fmt = (x: number, d = 4): string => x.toFixed(d);
const g = geocentricStats('sun-geocentric-1800-2200.json');
console.log(`G1.1  1800-2200, n=${g.n}: max |dRA| ${fmt(g.maxRaArcsec)}"  max |dDec| ${fmt(g.maxDecArcsec)}"  max separation ${fmt(g.maxSeparationArcsec)}"  rms ${fmt(g.rmsSeparationArcsec)}"  (gate 5", stretch 1")`);
const w = geocentricStats('sun-geocentric-wide.json');
console.log(`G1.1  -1000..3000, n=${w.n}: max |dRA| ${fmt(w.maxRaArcsec)}"  max |dDec| ${fmt(w.maxDecArcsec)}"  max separation ${fmt(w.maxSeparationArcsec)}"  (gate 60")`);
const e = eotStats(1800, 2200);
console.log(`G1.2  EoT 1800-2200, n=${e.n}: identical inputs ${fmt(e.maxErrorSeconds)} s, end to end (kernel delta T, before 2026.9) ${fmt(e.maxErrorEndToEndSeconds)} s  (gate 0.5 s)`);
const t = topocentricStats(88);
console.log(`G1.3  topocentric |lat|<88, n=${t.n}: max separation ${fmt(t.maxSeparationDeg, 5)} deg  (gate 0.005 deg)`);
const p = topocentricStats(91, 88);
console.log(`G1.3  topocentric |lat|>=88 (polar motion not modelled), n=${p.n}: max separation ${fmt(p.maxSeparationDeg, 5)} deg`);
const r = riseSetStats();
console.log(`G1.3  rise/set |lat|<=60, n=${r.n}: max error ${fmt(r.maxErrorSeconds)} s  (gate 10 s)`);
const s = seasonStats();
console.log(`      seasons, n=${s.n}: max longitude error ${fmt(s.maxLongitudeErrorArcsec)}" = ${fmt(s.maxTimeErrorSeconds, 2)} s of time`);
