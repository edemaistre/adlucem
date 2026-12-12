/**
 * Builds the JPL Horizons reference fixtures used by the Gate 1 tests (tools/validation/fixtures/*.json).
 *
 *   pnpm exec tsx tools/validation/scripts/fetch-horizons.ts [name ...]
 *   names: geocentric wide eot topocentric events   (default: all)
 *
 * Source: https://ssd.jpl.nasa.gov/api/horizons.api (documentation https://ssd-api.jpl.nasa.gov/doc/horizons.html).
 * Target 10 (Sun). TIME_TYPE='TT' with TLIST_TYPE='JD': every time argument is a Julian Date on the TT scale, so the comparisons need no
 * time-scale conversion. ANG_FORMAT='DEG', EXTRA_PREC='YES' (about 1e-9 degree), CSV output. The apparent place is the airless apparent place of
 * date (light time, deflection, aberration, precession and nutation, "a-app" columns).
 * Random instants: mulberry32 PRNG, seed in each fixture header. At most about 2 requests per second, retry with exponential backoff.
 * The kernel is imported only to choose sample windows around events; expected values always come from Horizons.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calendarToJd, deltaTSeconds, instantToJdTt, sunRiseTransitSet, sunSeasons, jdTtToInstant, instantFromGregorian } from '../../../packages/astro/src/index.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'fixtures');
const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const D2R = Math.PI / 180;

export function mulberry32(seed: number): () => number {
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

interface Table {
  header: string[];
  rows: string[][];
}

function parse(text: string): Table {
  const lines = text.split('\n');
  const hi = lines.findIndex((l) => l.includes('Date__'));
  const soe = lines.indexOf('$$SOE');
  const eoe = lines.indexOf('$$EOE');
  const header = lines[hi]!.split(',').map((s) => s.trim());
  const rows = lines.slice(soe + 1, eoe).map((l) => l.split(',').map((s) => s.trim()));
  return { header, rows };
}

function col(t: Table, name: string): number {
  const i = t.header.findIndex((h) => h === name || h.startsWith(name));
  if (i < 0) throw new Error(`column ${name} not in ${t.header.join('|')}`);
  return i;
}

/** Numeric cell, with a fallback for "n.a." (UT1-UTC is not available before 1962; Times before 1962 are UT1 and TDB-UT is then delta T itself). */
function cell(v: string | undefined, fallback = 0): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : fallback;
}

function fmtJd(jd: number): string {
  return jd.toFixed(9);
}

function chunks<T>(a: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}

const geocentric = { COMMAND: "'10'", CENTER: "'500@399'" };
function site(lonDeg: number, latDeg: number, altKm: number): Record<string, string> {
  return { COMMAND: "'10'", CENTER: "'coord@399'", COORD_TYPE: "'GEODETIC'", SITE_COORD: `'${lonDeg.toFixed(6)},${latDeg.toFixed(6)},${altKm.toFixed(6)}'` };
}
const tlist = (jds: string[]): string => jds.map((j) => `'${j}'`).join(' ');

function randomJds(rand: () => number, fromJd: number, toJd: number, n: number): string[] {
  const set = new Set<string>();
  while (set.size < n) set.add(fmtJd(fromJd + rand() * (toJd - fromJd)));
  return [...set].sort((a, b) => Number(a) - Number(b));
}

function header(extra: Record<string, unknown>): Record<string, unknown> {
  return {
    provenance: {
      source: 'JPL Horizons API',
      url: API,
      documentation: 'https://ssd-api.jpl.nasa.gov/doc/horizons.html',
      retrieved: new Date().toISOString(),
      ephemeris: versionLine,
      timeScale: "TIME_TYPE='TT', TLIST_TYPE='JD': times are Julian Dates TT",
      generator: 'tools/validation/scripts/fetch-horizons.ts',
      prng: 'mulberry32',
      ...extra,
    },
  };
}

function save(name: string, obj: Record<string, unknown>): void {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, name), JSON.stringify(obj));
  console.log(`wrote ${name}`);
}

async function fetchGeocentric(name: string, jds: string[], seed: number, range: string): Promise<void> {
  const rows: number[][] = [];
  for (const batch of chunks(jds, 75)) {
    const t = parse(await query({ ...geocentric, TLIST: tlist(batch), QUANTITIES: "'2,20,31'" }));
    if (t.rows.length !== batch.length) throw new Error(`row count ${t.rows.length} != ${batch.length}`);
    const [ira, idec, ilon, ilat, idist] = [col(t, 'R.A.__(a-app)'), col(t, 'DEC___(a-app)'), col(t, 'ObsEcLon'), col(t, 'ObsEcLat'), col(t, 'delta')];
    t.rows.forEach((r, i) => rows.push([Number(batch[i]), Number(r[ira]), Number(r[idec]), Number(r[ilon]), Number(r[ilat]), Number(r[idist])]));
    process.stdout.write(`\r${name} ${rows.length}/${jds.length}`);
  }
  process.stdout.write('\n');
  save(name, { ...header({ seed, range, center: '500@399 (geocentric)', quantities: '2 (apparent RA, Dec), 31 (observer ecliptic lon, lat of date), 20 (delta)' }), columns: ['jdTt', 'raDeg', 'decDeg', 'eclLonDeg', 'eclLatDeg', 'deltaAu'], rows });
}

async function fetchEot(): Promise<void> {
  const rand = mulberry32(777);
  const jds = [...randomJds(rand, calendarToJd(1800, 1, 1), calendarToJd(2200, 1, 1), 3000), ...randomJds(rand, calendarToJd(-1000, 1, 1), calendarToJd(3000, 1, 1), 600)];
  const sorted = [...new Set(jds)].sort((a, b) => Number(a) - Number(b));
  const rows: number[][] = [];
  for (const batch of chunks(sorted, 75)) {
    const geo = parse(await query({ ...geocentric, TLIST: tlist(batch), QUANTITIES: "'2'" }));
    const loc = parse(await query({ ...site(0, 0, 0), TLIST: tlist(batch), QUANTITIES: "'A'" }));
    if (geo.rows.length !== batch.length || loc.rows.length !== batch.length) throw new Error('row count');
    const [ira, ilast, idt, idut, isol] = [col(geo, 'R.A.__(a-app)'), col(loc, 'L_Ap_Sid_Time'), col(loc, 'TDB-UT'), col(loc, 'UT1-UTC'), col(loc, 'L_Ap_SOL_Time')];
    batch.forEach((jd, i) => rows.push([Number(jd), Number(geo.rows[i]![ira]), Number(loc.rows[i]![ilast]), Number(loc.rows[i]![idt]), cell(loc.rows[i]![idut]), Number(loc.rows[i]![isol])]));
    process.stdout.write(`\reot ${rows.length}/${sorted.length}`);
  }
  process.stdout.write('\n');
  save('sun-eot.json', {
    ...header({
      seed: 777,
      range: '3000 instants 1800-2200 and 600 instants -1000..+3000',
      derivation:
        'EoT_ref = wrap(12 h + (LAST_site(lon 0) - RA_geocentric_apparent/15) - UT1 time of day), UT1 = TT - (TDB-UT) + (UT1-UTC): TDB-UT is TDB minus the UTC-labelled time (TDB-TT below 2 ms is neglected) and UT1-UTC is the Earth orientation value in the Horizons output (0 where n.a., before 1962 TDB-UT is delta T itself). Site (0, 0, 0): LAST is independent of latitude and of parallax. L_Ap_SOL_Time (topocentric apparent solar time) is stored for information.',
    }),
    columns: ['jdTt', 'raGeoDeg', 'lastHours', 'tdbMinusUtSeconds', 'ut1MinusUtcSeconds', 'apparentSolarTimeHoursTopocentric'],
    rows,
  });
}

async function fetchTopocentric(): Promise<void> {
  const rand = mulberry32(4242);
  const fixed: Array<[number, number, number]> = [[0, 0, 0], [2.35, 48.85, 0.035], [-70, -33, 0.5], [139.7, 35.7, 0], [-122.4, 37.8, 0.01], [179.9, -45, 0], [-179.9, 60, 0], [15, 89.9, 0], [45, -89.9, 0], [30, 85, 0], [-100, -88, 0], [60, 89, 0], [-20, 89.5, 0], [150, -85, 0], [-45, 88, 0], [12, 66.56, 0], [-60, -23.44, 3.0], [100, 23.44, 1.2]];
  const sites = [...fixed];
  while (sites.length < 46) sites.push([-180 + 360 * rand(), Math.asin(2 * rand() - 1) / D2R, rand() < 0.5 ? 0 : rand() * 3]);
  const out: Array<{ lonDeg: number; latDeg: number; altKm: number; rows: number[][] }> = [];
  for (const [lon, lat, alt] of sites) {
    const jds = randomJds(rand, calendarToJd(1900, 1, 1), calendarToJd(2100, 1, 1), 100);
    const rows: number[][] = [];
    for (const batch of chunks(jds, 50)) {
      const t = parse(await query({ ...site(lon, lat, alt), TLIST: tlist(batch), QUANTITIES: "'A'" }));
      if (t.rows.length !== batch.length) throw new Error('row count');
      const [iaz, iel, ira, idec, idt, idut] = [col(t, 'Azimuth_(a-app)'), col(t, 'Elevation_(a-app)'), col(t, 'R.A.__(a-app)'), col(t, 'DEC___(a-app)'), col(t, 'TDB-UT'), col(t, 'UT1-UTC')];
      t.rows.forEach((r, i) => rows.push([Number(batch[i]), Number(r[iaz]), Number(r[iel]), Number(r[ira]), Number(r[idec]), Number(r[idt]), cell(r[idut])]));
    }
    out.push({ lonDeg: Number(lon.toFixed(6)), latDeg: Number(lat.toFixed(6)), altKm: Number(alt.toFixed(6)), rows });
    process.stdout.write(`\rtopocentric ${out.length}/${sites.length}`);
  }
  process.stdout.write('\n');
  save('sun-topocentric.json', { ...header({ seed: 4242, range: '46 sites x 100 instants, 1900-2100, airless apparent topocentric place (APPARENT=AIRLESS)' }), columns: ['jdTt', 'azDeg', 'elDeg', 'raTopoDeg', 'decTopoDeg', 'tdbMinusUtSeconds', 'ut1MinusUtcSeconds'], sites: out });
}

async function fetchEvents(): Promise<void> {
  const rand = mulberry32(99);
  const cases: Array<Record<string, unknown>> = [];
  const n = 36;
  const fixedLat = [0, 10, -10, 20, -20, 35, -35, 45, -45, 52, -52, 58, -58, 60, -60];
  for (let k = 0; k < n; k++) {
    const lat = k < fixedLat.length ? fixedLat[k]! : -60 + 120 * rand();
    const lon = -180 + 360 * rand();
    const year = 2000 + Math.floor(rand() * 41);
    const month = 1 + Math.floor(rand() * 12);
    const day = 1 + Math.floor(rand() * 28);
    const dayStart = instantFromGregorian(year, month, day, 0) - (lon / 15) * 3.6e6;
    const r = sunRiseTransitSet(dayStart, lat * D2R, lon * D2R, { h0Rad: 0 });
    for (const kind of ['rise', 'set'] as const) {
      const ev = r[kind];
      if (ev === null) continue;
      const centreJd = instantToJdTt(ev);
      const jds: string[] = [];
      for (let i = -30; i <= 30; i++) jds.push(fmtJd(centreJd + (i * 30) / 86400));
      const t = parse(await query({ ...site(lon, lat, 0), TLIST: tlist(jds), QUANTITIES: "'A'" }));
      const [iel, idt, idut] = [col(t, 'Elevation_(a-app)'), col(t, 'TDB-UT'), col(t, 'UT1-UTC')];
      cases.push({ latDeg: lat, lonDeg: lon, dayStartInstant: dayStart, kind, samples: t.rows.map((row, i) => [Number(jds[i]), Number(row[iel])]), tdbMinusUtSeconds: Number(t.rows[30]![idt]), ut1MinusUtcSeconds: cell(t.rows[30]![idut]) });
    }
    process.stdout.write(`\revents ${k + 1}/${n}`);
  }
  process.stdout.write('\n');
  // Seasons: Horizons apparent ecliptic longitude at the TT instants where the kernel says the longitude crosses 0, 90, 180, 270 degrees.
  const season: Array<{ year: number; targetDeg: number; jdTt: number; eclLonDeg: number }> = [];
  const wanted: Array<[number, number, number]> = [];
  for (let y = 1990; y <= 2040; y += 5) {
    const s = sunSeasons(y);
    [s.marchEquinox, s.juneSolstice, s.septemberEquinox, s.decemberSolstice].forEach((ins, i) => wanted.push([y, i * 90, instantToJdTt(ins)]));
  }
  const jds = wanted.map((w) => fmtJd(w[2]));
  const t = parse(await query({ ...geocentric, TLIST: tlist(jds), QUANTITIES: "'31'" }));
  const ilon = col(t, 'ObsEcLon');
  const order = jds.map((j, i) => [Number(j), i] as const).sort((a, b) => a[0] - b[0]);
  order.forEach(([, i], k) => season.push({ year: wanted[i]![0], targetDeg: wanted[i]![1], jdTt: Number(jds[i]), eclLonDeg: Number(t.rows[k]![ilon]) }));
  save('sun-events.json', { ...header({ seed: 99, range: 'rise/set windows (+-15 min at 30 s, airless apparent elevation) and season checks (apparent ecliptic longitude at kernel season instants)', note: 'jdTtToInstant is not used for expected values' }), riseSet: cases, seasons: season });
  void jdTtToInstant;
  void deltaTSeconds;
}

async function main(): Promise<void> {
  const want = new Set(process.argv.slice(2));
  const all = want.size === 0;
  if (all || want.has('geocentric')) {
    await fetchGeocentric('sun-geocentric-1800-2200.json', randomJds(mulberry32(20261212), calendarToJd(1800, 1, 1), calendarToJd(2200, 1, 1), 20000), 20261212, '20000 uniform instants 1800-2200');
  }
  if (all || want.has('wide')) {
    await fetchGeocentric('sun-geocentric-wide.json', randomJds(mulberry32(31415926), calendarToJd(-1000, 1, 1), calendarToJd(3000, 1, 1), 4000), 31415926, '4000 uniform instants -1000..+3000');
  }
  if (all || want.has('eot')) await fetchEot();
  if (all || want.has('topocentric')) await fetchTopocentric();
  if (all || want.has('events')) await fetchEvents();
  console.log(`done, ${requestCount} requests`);
}

void main();
