/**
 * Generates the TypeScript data modules of @adlucem/astro from the raw files stored in tools/validation/raw.
 *
 *   pnpm exec tsx tools/validation/scripts/generate-data.ts            # regenerate from the stored raw files
 *   pnpm exec tsx tools/validation/scripts/generate-data.ts --refetch  # download the raw files again first
 *
 * Raw sources (never typed from memory):
 *   VSOP87D.ear       ftp.imcce.fr/pub/ephem/planets/vsop87 (Bretagnon and Francou 1988), also CDS catalogue VI/81
 *   nut00b.c          ERFA (liberfa/erfa) src/nut00b.c, BSD-3-Clause, derived from IAU SOFA
 *   leap-seconds.list IANA tzdb, public domain
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const rawDir = join(here, '..', 'raw');
const outDir = join(here, '..', '..', '..', 'packages', 'astro', 'src', 'data');

const SOURCES = {
  'VSOP87D.ear': 'https://ftp.imcce.fr/pub/ephem/planets/vsop87/VSOP87D.ear',
  'nut00b.c': 'https://raw.githubusercontent.com/liberfa/erfa/master/src/nut00b.c',
  'leap-seconds.list': 'https://data.iana.org/time-zones/tzdb/leap-seconds.list',
} as const;

/** Truncation of the VSOP87D Earth series: a term is kept when amplitude * TREF^power >= cutoff. */
export const TRUNCATION = {
  /** Largest |T| in Julian millennia the cutoff is calibrated for (year -1000 is T = -3). */
  TREF: 3,
  /** Cutoff in radians for L and B. 1 arcsec = 4.848e-6 rad. */
  cutoffAngle: 2e-7,
  /** Cutoff in AU for R (only used for the light-time and the distance output). */
  cutoffRadius: 2e-6,
};

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

async function refetch(): Promise<void> {
  mkdirSync(rawDir, { recursive: true });
  for (const [name, url] of Object.entries(SOURCES)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    writeFileSync(join(rawDir, name), Buffer.from(await res.arrayBuffer()));
    console.log(`fetched ${url}`);
  }
}

function provenance(name: keyof typeof SOURCES, licence: string): string {
  const buf = readFileSync(join(rawDir, name));
  return [
    ` * Source:    ${SOURCES[name]}`,
    ` * Raw file:  tools/validation/raw/${name} (sha256 ${sha256(buf)})`,
    ` * Licence:   ${licence}`,
    ` * Generated: tools/validation/scripts/generate-data.ts. Do not edit by hand.`,
  ].join('\n');
}

function num(x: number): string {
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
}

function genVsop(): void {
  const text = readFileSync(join(rawDir, 'VSOP87D.ear'), 'utf8').split('\n');
  const series: Record<string, number[][]> = { L: [[], [], [], [], [], []], B: [[], [], [], [], [], []], R: [[], [], [], [], [], []] };
  const total: Record<string, number> = { L: 0, B: 0, R: 0 };
  const kept: Record<string, number> = { L: 0, B: 0, R: 0 };
  let current: number[] | null = null;
  let name = '';
  let power = 0;
  for (const line of text) {
    if (line.trim() === '') continue;
    const h = /^\s*VSOP87 VERSION (\S+)\s+(\S+)\s+VARIABLE (\d) \(LBR\)\s+\*T\*\*(\d)\s+(\d+) TERMS/.exec(line);
    if (h) {
      if (h[2] !== 'EARTH' || !h[1]!.startsWith('D')) throw new Error(`unexpected header: ${line}`);
      name = ['', 'L', 'B', 'R'][Number(h[3])]!;
      power = Number(h[4]);
      current = series[name]![power]!;
      continue;
    }
    if (current === null) throw new Error('term before header');
    // Fixed fields: the last five numbers are S, K, A, B, C. A cos(B + C T) is the term.
    const f = line.trim().split(/\s+/);
    const A = Number(f[f.length - 3]);
    const B = Number(f[f.length - 2]);
    const C = Number(f[f.length - 1]);
    if (![A, B, C].every(Number.isFinite)) throw new Error(`bad term: ${line}`);
    total[name] = total[name]! + 1;
    const cutoff = name === 'R' ? TRUNCATION.cutoffRadius : TRUNCATION.cutoffAngle;
    if (A * Math.pow(TRUNCATION.TREF, power) >= cutoff) {
      current.push(A, B, C);
      kept[name] = kept[name]! + 1;
    }
  }
  const lines: string[] = [];
  lines.push('/**', ' * VSOP87 version D, Earth, heliocentric spherical coordinates of the dynamical mean ecliptic and equinox of date.', ' * Variable series are A cos(B + C T), T in Julian millennia of TT from J2000.0, L and B in radians, R in AU.', ' * Each array is flat: [A0, B0, C0, A1, B1, C1, ...]. Index of the outer array is the power of T.', ' *', provenance('VSOP87D.ear', 'Data of the Bureau des Longitudes (Bretagnon and Francou, A&A 202, 309, 1988), distributed openly by IMCCE and CDS'), ' *', ` * Truncation: a term is kept when A * ${TRUNCATION.TREF}^power >= cutoff, cutoff ${TRUNCATION.cutoffAngle} rad for L and B, ${TRUNCATION.cutoffRadius} AU for R.`, ` * Terms kept / in the file: L ${kept['L']}/${total['L']}, B ${kept['B']}/${total['B']}, R ${kept['R']}/${total['R']}.`, ' */');
  for (const v of ['L', 'B', 'R'] as const) {
    lines.push(`export const VSOP87D_EARTH_${v}: ReadonlyArray<ReadonlyArray<number>> = [`);
    for (const arr of series[v]!) lines.push(`  [${arr.map(num).join(',')}],`);
    lines.push('];');
  }
  lines.push(`export const VSOP87D_TERMS = { kept: ${JSON.stringify(kept)}, inFile: ${JSON.stringify(total)} } as const;`, '');
  writeFileSync(join(outDir, 'vsop87d-earth.ts'), lines.join('\n'));
  console.log('vsop87d-earth.ts', kept, total);
}

function genNutation(): void {
  const text = readFileSync(join(rawDir, 'nut00b.c'), 'utf8');
  const start = text.indexOf('} x[] = {');
  const end = text.indexOf('/* Number of terms in the series */');
  const block = text.slice(start, end);
  const rows: number[][] = [];
  for (const m of block.matchAll(/\{\s*([^{}]+?)\s*\}/g)) {
    const f = m[1]!.split(',').map((s) => Number(s.trim()));
    if (f.length === 11 && f.every(Number.isFinite)) rows.push(f);
  }
  if (rows.length !== 77) throw new Error(`expected 77 nutation terms, got ${rows.length}`);
  const lines: string[] = [];
  lines.push('/**', ' * IAU 2000B luni-solar nutation series (McCarthy and Luzum 2003, MHB_2000_SHORT of Luzum 2001), 77 terms, as in ERFA nut00b.', ' * Row: [nl, nlp, nf, nd, nom, ps, pst, pc, ec, ect, es]; coefficients in units of 0.1 microarcsecond (and per Julian century for pst, ect).', ' *   dpsi = sum((ps + pst t) sin(arg) + pc cos(arg)), deps = sum((ec + ect t) cos(arg) + es sin(arg)), arg = nl l + nlp l\' + nf F + nd D + nom Om.', ' *', provenance('nut00b.c', 'BSD-3-Clause, ERFA (NumFOCUS), derived from IAU SOFA'), ' */', 'export const NUT00B_ROWS: ReadonlyArray<ReadonlyArray<number>> = [');
  for (const r of rows) lines.push(`  [${r.map(num).join(',')}],`);
  lines.push('];', '');
  writeFileSync(join(outDir, 'nut00b-data.ts'), lines.join('\n'));
  console.log('nut00b-data.ts', rows.length, 'terms');
}

function genLeap(): void {
  const text = readFileSync(join(rawDir, 'leap-seconds.list'), 'utf8').split('\n');
  const NTP_TO_UNIX = 2208988800;
  const entries: Array<[number, number]> = [];
  let expires = 0;
  let updated = 0;
  for (const line of text) {
    const t = line.trim();
    if (t.startsWith('#@')) expires = Number(t.slice(2).trim());
    else if (t.startsWith('#$')) updated = Number(t.slice(2).trim());
    else if (t !== '' && !t.startsWith('#')) {
      const f = t.split(/\s+/);
      entries.push([(Number(f[0]) - NTP_TO_UNIX) * 1000, Number(f[1])]);
    }
  }
  if (entries.length < 28 || !expires) throw new Error('leap-seconds.list parse failure');
  const lines: string[] = [];
  lines.push('/**', ' * TAI-UTC from the IANA leap-seconds.list. Each row is [unix ms at which the value takes effect, TAI-UTC in seconds].', ' * The first row (1972-01-01) is 10 s: the start of the integer-leap-second UTC.', ' *', provenance('leap-seconds.list', 'public domain (IANA tz database)'), ` * File last updated (NTP seconds): ${updated}. Expiry (NTP seconds): ${expires}.`, ' */', 'export const LEAP_SECONDS: ReadonlyArray<readonly [number, number]> = [');
  for (const [ms, d] of entries) lines.push(`  [${ms}, ${d}],`);
  lines.push('];', `/** Unix ms after which the table is no longer guaranteed complete (the file's expiry date). */`, `export const LEAP_SECONDS_EXPIRY_MS = ${(expires - NTP_TO_UNIX) * 1000};`, '');
  writeFileSync(join(outDir, 'leap-seconds-data.ts'), lines.join('\n'));
  console.log('leap-seconds-data.ts', entries.length, 'rows');
}

async function main(): Promise<void> {
  if (process.argv.includes('--refetch') || !existsSync(join(rawDir, 'VSOP87D.ear'))) await refetch();
  mkdirSync(outDir, { recursive: true });
  genVsop();
  genNutation();
  genLeap();
}

void main();
