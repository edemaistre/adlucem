/**
 * Extra JPL Horizons fixtures for the Gate 1 hardening pass (2026-12-13).
 *
 *   pnpm exec tsx tools/validation/scripts/fetch-horizons-hardening.ts [polar deltat refraction ...]
 *
 *   polar       sun-topocentric-polar.json: 48 sites with |latitude| >= 80 degrees (including both poles), 50 instants inside the Horizons
 *               Earth-orientation data coverage (1962-03 to 2026-11) plus 20 instants outside it (1900-1961 and 2027-04 to 2100). Seed 8128.
 *   deltat      sun-deltat-oos.json: 200 instants in -1000..1799 and 200 in 1800..2026.8, seed 5150 (the envelope was calibrated on sun-eot.json, seed 777).
 *   refraction  sun-refraction.json: 240 site and instant pairs with the airless Sun between 0 and 60 degrees, queried with APPARENT=AIRLESS and
 *               APPARENT=REFRACTED. Seed 6021. Instants are chosen with the kernel only to hit the altitude range; all values come from Horizons.
 *
 * Source: https://ssd.jpl.nasa.gov/api/horizons.api, same conventions as fetch-horizons.ts (TT Julian Dates, EXTRA_PREC, POST, 2 requests per second).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calendarToJd, sunTopocentric, jdTtToInstant, instantFromGregorian } from '../../../packages/astro/src/index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'fixtures');
const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const D2R = Math.PI / 180;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
let lastRequest = 0;
let requestCount = 0;
let versionLine = '';
let eopLine = '';

async function query(params: Record<string, string>): Promise<string> {
  const qs = new URLSearchParams({ format: 'text', OBJ_DATA: "'NO'", MAKE_EPHEM: "'YES'", EPHEM_TYPE: "'OBSERVER'", TLIST_TYPE: "'JD'", TIME_TYPE: "'TT'", ANG_FORMAT: "'DEG'", EXTRA_PREC: "'YES'", CSV_FORMAT: "'YES'", TIME_DIGITS: "'FRACSEC'", ...params });
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = lastRequest + 500 - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequest = Date.now();
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: qs.toString() });
      const text = await res.text();
      requestCount++;
      if (res.ok && text.includes('$$SOE')) {
        const m = /Target body name: .*\{source: ([^}]+)\}/.exec(text);
        if (m && !versionLine) versionLine = `Sun ephemeris ${m[1]}`;
        const e = /EOP file\s*:.*\n.*EOP coverage\s*:.*/.exec(text);
        if (e) eopLine = e[0].replace(/\s+/g, ' ');
        return text;
      }
      console.error(`attempt ${attempt}: HTTP ${res.status} ${text.slice(0, 200).replace(/\n/g, ' ')}`);
    } catch (e) {
      console.error(`attempt ${attempt}: ${String(e)}`);
    }
    await sleep(2000 * 2 ** attempt);
  }
  throw new Error('Horizons request failed after retries');
}

interface Table { header: string[]; rows: string[][] }
function parse(text: string): Table {
  const lines = text.split('\n');
  const hi = lines.findIndex((l) => l.includes('Date__'));
  const soe = lines.indexOf('$$SOE');
  const eoe = lines.indexOf('$$EOE');
  return { header: lines[hi]!.split(',').map((s) => s.trim()), rows: lines.slice(soe + 1, eoe).map((l) => l.split(',').map((s) => s.trim())) };
}
function col(t: Table, name: string): number {
  const i = t.header.findIndex((h) => h === name || h.startsWith(name));
  if (i < 0) throw new Error(`column ${name} not in ${t.header.join('|')}`);
  return i;
}
function cell(v: string | undefined, fallback = 0): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : fallback;
}
const fmtJd = (jd: number): string => jd.toFixed(9);
const tlist = (jds: string[]): string => jds.map((j) => `'${j}'`).join(' ');
function chunks<T>(a: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}
function randomJds(rand: () => number, fromJd: number, toJd: number, n: number): string[] {
  const set = new Set<string>();
  while (set.size < n) set.add(fmtJd(fromJd + rand() * (toJd - fromJd)));
  return [...set].sort((a, b) => Number(a) - Number(b));
}
const site = (lon: number, lat: number, altKm: number): Record<string, string> => ({ COMMAND: "'10'", CENTER: "'coord@399'", COORD_TYPE: "'GEODETIC'", SITE_COORD: `'${lon.toFixed(6)},${lat.toFixed(6)},${altKm.toFixed(6)}'` });
function header(extra: Record<string, unknown>): Record<string, unknown> {
  return { provenance: { source: 'JPL Horizons API', url: API, documentation: 'https://ssd-api.jpl.nasa.gov/doc/horizons.html', retrieved: new Date().toISOString(), ephemeris: versionLine, eop: eopLine, timeScale: "TIME_TYPE='TT', TLIST_TYPE='JD': times are Julian Dates TT", generator: 'tools/validation/scripts/fetch-horizons-hardening.ts', prng: 'mulberry32', ...extra } };
}
function save(name: string, obj: Record<string, unknown>): void {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, name), JSON.stringify(obj));
  console.log(`wrote ${name}`);
}

async function fetchPolar(): Promise<void> {
  const seed = 8128;
  const rand = mulberry32(seed);
  const lats = [90, -90, 89.99, -89.99, 89.9, -89.9, 89.7, -89.7, 89.5, -89.5, 89.2, -89.2, 89, -89, 88.7, -88.7, 88.4, -88.4, 88, -88, 87, -87, 86, -86, 85, -85, 84, -84, 83, -83, 82, -82, 81, -81, 80, -80];
  const sites: Array<[number, number, number]> = lats.map((lat) => [-180 + 360 * rand(), lat, rand() < 0.7 ? 0 : rand() * 2]);
  while (sites.length < 48) sites.push([-180 + 360 * rand(), (rand() < 0.5 ? -1 : 1) * (80 + 10 * rand()), 0]);
  const inside = [calendarToJd(1962, 3, 1), calendarToJd(2026, 11, 1)] as const;
  const out: Array<Record<string, unknown>> = [];
  for (const [lon, lat, alt] of sites) {
    const jdsIn = randomJds(rand, inside[0], inside[1], 50);
    const jdsOut = [...randomJds(rand, calendarToJd(1900, 1, 1), calendarToJd(1961, 12, 1), 10), ...randomJds(rand, calendarToJd(2027, 4, 1), calendarToJd(2100, 1, 1), 10)];
    const rows: number[][] = [];
    for (const [group, jds] of [[1, jdsIn], [0, jdsOut]] as const) {
      const t = parse(await query({ ...site(lon, lat, alt), TLIST: tlist(jds), QUANTITIES: "'A'" }));
      if (t.rows.length !== jds.length) throw new Error('row count');
      const [iaz, iel, idt, idut] = [col(t, 'Azimuth_(a-app)'), col(t, 'Elevation_(a-app)'), col(t, 'TDB-UT'), col(t, 'UT1-UTC')];
      t.rows.forEach((r, i) => rows.push([Number(jds[i]), Number(r[iaz]), Number(r[iel]), Number(r[idt]), cell(r[idut]), group]));
    }
    out.push({ lonDeg: Number(lon.toFixed(6)), latDeg: Number(lat.toFixed(6)), altKm: Number(alt.toFixed(6)), rows });
    process.stdout.write(`\rpolar ${out.length}/${sites.length}`);
  }
  process.stdout.write('\n');
  save('sun-topocentric-polar.json', { ...header({ seed, range: '48 sites with |lat| >= 80 degrees; per site 50 instants 1962-03..2026-11 (group 1, inside the Horizons EOP data) and 20 instants 1900-1961 and 2027-04..2100 (group 0, outside); airless apparent topocentric place' }), columns: ['jdTt', 'azDeg', 'elDeg', 'tdbMinusUtSeconds', 'ut1MinusUtcSeconds', 'insideEopCoverage'], sites: out });
}

async function fetchDeltaT(): Promise<void> {
  const seed = 5150;
  const rand = mulberry32(seed);
  const jds = [...randomJds(rand, calendarToJd(-1000, 1, 1), calendarToJd(1800, 1, 1), 200), ...randomJds(rand, calendarToJd(1800, 1, 1), calendarToJd(2026, 10, 25), 200)];
  const rows: number[][] = [];
  for (const batch of chunks(jds, 75)) {
    const t = parse(await query({ ...site(0, 0, 0), TLIST: tlist(batch), QUANTITIES: "'A'" }));
    if (t.rows.length !== batch.length) throw new Error('row count');
    const [idt, idut] = [col(t, 'TDB-UT'), col(t, 'UT1-UTC')];
    t.rows.forEach((r, i) => rows.push([Number(batch[i]), Number(r[idt]), cell(r[idut])]));
    process.stdout.write(`\rdeltat ${rows.length}/${jds.length}`);
  }
  process.stdout.write('\n');
  save('sun-deltat-oos.json', { ...header({ seed, range: '200 uniform instants -1000..1799 and 200 uniform instants 1800..2026-10-25 (TT Julian dates)', note: 'TDB-UT is TDB minus the UTC-labelled time (delta T itself before 1962); true TT-UT1 = TDB-UT - UT1-UTC (TDB-TT below 2 ms neglected). Not used to calibrate the delta T envelope.' }), columns: ['jdTt', 'tdbMinusUtSeconds', 'ut1MinusUtcSeconds'], rows });
}

async function fetchRefraction(): Promise<void> {
  const seed = 6021;
  const rand = mulberry32(seed);
  const rows: number[][] = [];
  const sites: Array<{ lonDeg: number; latDeg: number; altKm: number; jds: string[] }> = [];
  // 30 sites, 8 instants each, altitude bins of 0-60 degrees in steps of 7.5 degrees: one instant per bin and site.
  for (let k = 0; k < 30; k++) {
    const lat = Math.asin(2 * rand() - 1) / D2R * 0.85; // avoid the extreme caps; polar sites have the Sun near the horizon only
    const lon = -180 + 360 * rand();
    const alt = rand() < 0.5 ? 0 : rand() * 2;
    const jds: string[] = [];
    for (let bin = 0; bin < 8; bin++) {
      for (let tries = 0; tries < 20000; tries++) {
        const jd = calendarToJd(1990, 1, 1) + rand() * 365.25 * 40;
        const a = sunTopocentric(jdTtToInstant(jd), lat * D2R, lon * D2R, { heightM: alt * 1000 }).altitudeRad / D2R;
        if (a >= bin * 7.5 + 0.05 && a < (bin + 1) * 7.5 - 0.05) {
          jds.push(fmtJd(jd));
          break;
        }
      }
    }
    sites.push({ lonDeg: Number(lon.toFixed(6)), latDeg: Number(lat.toFixed(6)), altKm: Number(alt.toFixed(6)), jds: [...new Set(jds)].sort((a, b) => Number(a) - Number(b)) });
  }
  for (const s of sites) {
    const base = { ...site(s.lonDeg, s.latDeg, s.altKm), TLIST: tlist(s.jds), QUANTITIES: "'4'" };
    const air = parse(await query({ ...base, APPARENT: "'AIRLESS'" }));
    const ref = parse(await query({ ...base, APPARENT: "'REFRACTED'" }));
    if (air.rows.length !== s.jds.length || ref.rows.length !== s.jds.length) throw new Error('row count');
    const [iaa, iae, ira, ire] = [col(air, 'Azi'), col(air, 'Elev'), col(ref, 'Azi'), col(ref, 'Elev')];
    s.jds.forEach((j, i) => rows.push([s.latDeg, s.lonDeg, s.altKm, Number(j), Number(air.rows[i]![iaa]), Number(air.rows[i]![iae]), Number(ref.rows[i]![ira]), Number(ref.rows[i]![ire])]));
    process.stdout.write(`\rrefraction ${rows.length}`);
  }
  process.stdout.write('\n');
  save('sun-refraction.json', { ...header({ seed, range: '30 sites, up to 8 instants each (1990-2030) with the airless Sun in 0-60 degrees, one per 7.5 degree bin; APPARENT=AIRLESS and APPARENT=REFRACTED queried separately', note: 'Horizons header: "Atmos refraction: YES (Earth refraction model)", no pressure or temperature input exists in the API. The kernel only selects instants; every elevation is from Horizons.' }), columns: ['latDeg', 'lonDeg', 'altKm', 'jdTt', 'azAirlessDeg', 'elAirlessDeg', 'azRefractedDeg', 'elRefractedDeg'], rows });
}

async function main(): Promise<void> {
  const want = new Set(process.argv.slice(2));
  const all = want.size === 0;
  if (all || want.has('deltat')) await fetchDeltaT();
  if (all || want.has('refraction')) await fetchRefraction();
  if (all || want.has('polar')) await fetchPolar();
  console.log(`done, ${requestCount} requests`);
  void instantFromGregorian;
}
void main();
