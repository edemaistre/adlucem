/**
 * Prints the Gate 1 measurements from the stored Horizons fixtures: pnpm exec tsx tools/validation/scripts/gate1-report.ts
 * The same functions back the *.gate.test.ts files, so the numbers here are the ones in docs/gates/GATE-1.md.
 */
import { geocentricStats, eotStats, topocentricStats, riseSetStats, seasonStats, refractionStats, deltaTOutOfSampleStats } from '../src/gate1-stats.ts';

const fmt = (x: number, d = 4): string => x.toFixed(d);
const g = geocentricStats('sun-geocentric-1800-2200.json');
console.log(`G1.1  1800-2200, n=${g.n}: max |dRA| ${fmt(g.maxRaArcsec)}"  max |dDec| ${fmt(g.maxDecArcsec)}"  max separation ${fmt(g.maxSeparationArcsec)}"  rms ${fmt(g.rmsSeparationArcsec)}"  (gate 5", stretch 1")`);
const w = geocentricStats('sun-geocentric-wide.json');
console.log(`G1.1  -1000..3000, n=${w.n}: max |dRA| ${fmt(w.maxRaArcsec)}"  max |dDec| ${fmt(w.maxDecArcsec)}"  max separation ${fmt(w.maxSeparationArcsec)}"  (gate 60")`);
const e = eotStats(1800, 2200);
console.log(`G1.2  EoT 1800-2200, n=${e.n}: identical inputs ${fmt(e.maxErrorSeconds)} s, end to end (kernel delta T, before 2026.9) ${fmt(e.maxErrorEndToEndSeconds)} s  (gate 0.5 s)`);
const bands: Array<[string, ReturnType<typeof topocentricStats>]> = [
  ['|lat| < 88, all instants 1900-2100', topocentricStats(88)],
  ['|lat| < 89.9, inside the EOP data', topocentricStats(89.9, 0, 'inside')],
  ['89.9 <= |lat| < 89.98, inside the EOP data, 1972 on', topocentricStats(89.98, 89.9, 'inside', ['general', 'polar'], 'kernel', 1972)],
  ['|lat| < 89, outside the EOP data', topocentricStats(89, 0, 'outside')],
  ['89.5 <= |lat| < 89.98, 1972 on, polar motion OFF', topocentricStats(89.98, 89.5, 'inside', ['general', 'polar'], 'off', 1972)],
  ['|lat| >= 89.98, inside the data, 1972 on (known exclusion)', topocentricStats(89.9999, 89.98, 'inside', ['general', 'polar'], 'kernel', 1972)],
  ['|lat| >= 89.98, all instants (known exclusion)', topocentricStats(90.0001, 89.98, 'all')],
];
for (const [label, t] of bands) {
  console.log(`G1.3  topocentric ${label}, n=${t.n}: max separation ${fmt(t.maxSeparationDeg, 5)} deg, max elevation difference ${fmt(t.maxElevationDeg, 5)} deg  (gate 0.005 deg)`);
}
const r = riseSetStats();
console.log(`G1.3  rise/set |lat|<=60, n=${r.n}: max error ${fmt(r.maxErrorSeconds)} s  (gate 10 s)`);
const s = seasonStats();
console.log(`      seasons, n=${s.n}: max longitude error ${fmt(s.maxLongitudeErrorArcsec)}" = ${fmt(s.maxTimeErrorSeconds, 2)} s of time`);
const rf = refractionStats();
console.log(`      refraction vs Horizons, n=${rf.n}, altitude ${fmt(rf.minAltitudeDeg, 2)}..${fmt(rf.maxAltitudeDeg, 2)} deg: max |kernel - Horizons| ${fmt(rf.maxErrorArcsec)}", mean ${fmt(rf.meanErrorArcsec)}", spread ${fmt(rf.errorSpreadArcsec, 6)}", Horizons refraction up to ${fmt(rf.maxHorizonsRefractionArcsec, 1)}"`);
const d = deltaTOutOfSampleStats();
console.log(`      delta T envelope out of sample (seed 5150), n=${d.n} (${d.nBefore1800} before 1800): coverage ${fmt(d.coverage * 100, 1)} percent, worst ratio ${fmt(d.worstRatio, 3)}, largest difference ${fmt(d.maxDifferenceSeconds, 2)} s (${d.worst})`);
