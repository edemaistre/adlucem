/**
 * Generates packages/astro/src/data/eop-data.ts (Earth orientation: UT1-UTC and polar motion) from the stored IERS EOP C04 file.
 *
 *   pnpm exec tsx tools/validation/scripts/generate-eop-data.ts            # regenerate from the stored raw file
 *   pnpm exec tsx tools/validation/scripts/generate-eop-data.ts --refetch  # download the raw file again first (network)
 *
 * Raw source (never typed from memory): IERS EOP C04 time series, solution "20 C04" consistent with ITRF 2020, daily values at 0h UTC from
 * 1962-01-01, published by the IERS Earth Orientation Parameters Product Center (Paris Observatory):
 *   https://hpiers.obspm.fr/iers/eop/eopc04/eopc04.1962-now
 * (the IERS data centre URL https://datacenter.iers.org/data/latestVersion/EOP_14_C04_IAU2000A_one_file_1962-now.txt answered with a proxy error 502
 * from the run environment, the older 14 C04 series is superseded by 20 C04, and the USNO finals2000A.all starts in 1973).
 *
 * The module stores one sample every STEP_DAYS days (linear interpolation in the kernel), as integers of second differences in fixed units:
 *   polar motion x and y from 1962-01-01 (MJD 37665) in units of 5e-5 arcsec;
 *   w = UT1 - TAI = (UT1 - UTC) - (TAI - UTC) from 1972-01-01 (MJD 41317) in units of 5e-5 s. w is continuous across leap seconds, UT1 - UTC is not,
 *   which is why the kernel interpolates w and adds the exact leap-second table back. Before 1972 UTC is not an integer-leap-second scale and the kernel
 *   uses UT1 - UTC = 0.
 * The grid is anchored at 1962-01-01 so that 1972-01-01 falls on it (STEP_DAYS divides 3652). The last sample is the last grid point before the end of the data.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEAP_SECONDS } from '../../../packages/astro/src/data/leap-seconds-data.ts';

const here = dirname(fileURLToPath(import.meta.url));
const rawFile = join(here, '..', 'raw', 'eopc04.1962-now.txt');
const outFile = join(here, '..', '..', '..', 'packages', 'astro', 'src', 'data', 'eop-data.ts');
const URL_C04 = 'https://hpiers.obspm.fr/iers/eop/eopc04/eopc04.1962-now';

export const STEP_DAYS = Number(process.env['EOP_STEP_DAYS'] ?? 4);
export const POLAR_UNIT = Number(process.env['EOP_POLAR_UNIT'] ?? 5e-5);
export const UT1_UNIT = Number(process.env['EOP_UT1_UNIT'] ?? 5e-5);
const MJD_1962 = 37665;
const MJD_1972 = 41317;

export interface EopDaily {
  mjd: number[];
  x: number[];
  y: number[];
  dut1: number[];
}

export function parseC04(text: string): EopDaily {
  const out: EopDaily = { mjd: [], x: [], y: [], dut1: [] };
  for (const line of text.split('\n')) {
    if (line.startsWith('#') || line.trim() === '') continue;
    const f = line.trim().split(/\s+/).map(Number);
    out.mjd.push(f[4]!);
    out.x.push(f[5]!);
    out.y.push(f[6]!);
    out.dut1.push(f[7]!);
  }
  return out;
}

/** TAI - UTC at 0h UTC of an MJD, from the leap-second table. */
export function datAtMjd(mjd: number): number {
  const ms = (mjd - 40587) * 86_400_000;
  let v = LEAP_SECONDS[0]![1];
  for (const [m, d] of LEAP_SECONDS) if (ms >= m) v = d;
  return v;
}

function encode(values: number[]): number[] {
  const out: number[] = [values[0]!, values[1]! - values[0]!];
  for (let k = 2; k < values.length; k++) out.push(values[k]! - 2 * values[k - 1]! + values[k - 2]!);
  return out;
}

function lines(a: number[], per = 40): string {
  const rows: string[] = [];
  for (let i = 0; i < a.length; i += per) rows.push('  ' + a.slice(i, i + per).join(', ') + ',');
  return rows.join('\n');
}

async function main(): Promise<void> {
  if (process.argv.includes('--refetch') || !existsSync(rawFile)) {
    const res = await fetch(URL_C04);
    if (!res.ok) throw new Error(`${URL_C04}: HTTP ${res.status}`);
    writeFileSync(rawFile, Buffer.from(await res.arrayBuffer()));
    console.log(`fetched ${URL_C04}`);
  }
  const buf = readFileSync(rawFile);
  const sha = createHash('sha256').update(buf).digest('hex');
  const d = parseC04(buf.toString('utf8'));
  const first = d.mjd[0]!;
  const last = d.mjd[d.mjd.length - 1]!;
  if (first !== MJD_1962) throw new Error(`unexpected first MJD ${first}`);
  if (d.mjd.some((m, i) => m !== first + i)) throw new Error('the daily series is not contiguous');
  const K = Math.floor((last - MJD_1962) / STEP_DAYS);
  const lastGrid = MJD_1962 + K * STEP_DAYS;
  const px: number[] = [];
  const py: number[] = [];
  const w: number[] = [];
  let maxQ = 0;
  for (let k = 0; k <= K; k++) {
    const mjd = MJD_1962 + k * STEP_DAYS;
    const i = mjd - first;
    px.push(Math.round(d.x[i]! / POLAR_UNIT));
    py.push(Math.round(d.y[i]! / POLAR_UNIT));
    maxQ = Math.max(maxQ, Math.abs(px[k]! * POLAR_UNIT - d.x[i]!), Math.abs(py[k]! * POLAR_UNIT - d.y[i]!));
    if (mjd >= MJD_1972) w.push(Math.round((d.dut1[i]! - datAtMjd(mjd)) / UT1_UNIT));
  }
  if ((MJD_1972 - MJD_1962) % STEP_DAYS !== 0) throw new Error('STEP_DAYS must divide 3652');
  const lastDate = jdDate(lastGrid);
  const src = `/**
 * Earth orientation parameters: polar motion (x, y) and UT1 - TAI, sampled every ${STEP_DAYS} days from the IERS EOP C04 series.
 *
 * Source:    ${URL_C04}
 *            IERS EOP C04, solution "20 C04" (consistent with ITRF 2020), daily values at 0h UTC, Paris Observatory EOP Product Center.
 * Retrieved: 2026-12-12 (the file ends 2026-11-12, MJD ${last}).
 * Raw file:  tools/validation/raw/eopc04.1962-now.txt (sha256 ${sha})
 * Licence:   no licence text is attached to the file or to its readme; the product is published openly by the IERS EOP Product Center. Terms to be
 *            confirmed by the owner (docs/licences-data.md).
 * Generated: tools/validation/scripts/generate-eop-data.ts. Do not edit by hand.
 *
 * Layout: each array holds [first value, first difference, second differences...] as integers in the unit given below.
 * Polar motion: first sample 1962-01-01 (MJD ${MJD_1962}). UT1 - TAI: first sample 1972-01-01 (MJD ${MJD_1972}). Last sample ${lastDate} (MJD ${lastGrid}).
 */
export const EOP_STEP_DAYS = ${STEP_DAYS};
export const EOP_POLAR_START_MJD = ${MJD_1962};
export const EOP_UT1_START_MJD = ${MJD_1972};
/** Unit of the polar motion integers, arcseconds. */
export const EOP_POLAR_UNIT_ARCSEC = ${POLAR_UNIT};
/** Unit of the UT1 - TAI integers, seconds. */
export const EOP_UT1_UNIT_SECONDS = ${UT1_UNIT};
/** Pole coordinate x (towards the Greenwich meridian). */
export const EOP_X_CODE: readonly number[] = [
${lines(encode(px))}
];
/** Pole coordinate y (towards 90 degrees west). */
export const EOP_Y_CODE: readonly number[] = [
${lines(encode(py))}
];
/** UT1 - TAI = (UT1 - UTC) - (TAI - UTC). */
export const EOP_UT1_CODE: readonly number[] = [
${lines(encode(w))}
];
`;
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, src);
  const gz = gzipSync(Buffer.from(src)).length;
  console.log(`step ${STEP_DAYS} d: ${px.length} polar samples, ${w.length} UT1 samples, module ${src.length} bytes, gzip ${gz} bytes, max polar quantisation ${(maxQ * 1000).toFixed(4)} mas, last sample ${lastDate}`);
}

function jdDate(mjd: number): string {
  const d = new Date((mjd - 40587) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

void main();
