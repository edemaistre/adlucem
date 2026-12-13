import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Scratch space inside the repository (git-ignored), so tests never write outside the project folder. */
function scratchRoot(): string {
  const dir = join(process.cwd(), '.cache', 'test-tmp');
  mkdirSync(dir, { recursive: true });
  return dir;
}

const BIN = '/opt/homebrew/bin';
export const haveQpdf = existsSync(`${BIN}/qpdf`);
export const havePdfinfo = existsSync(`${BIN}/pdfinfo`);
export const havePdftoppm = existsSync(`${BIN}/pdftoppm`);

export function tmpFile(name: string, data: Uint8Array): { dir: string; path: string } {
  const dir = mkdtempSync(join(scratchRoot(), 'adlucem-exp-'));
  const path = join(dir, name);
  writeFileSync(path, data);
  return { dir, path };
}

export function qpdfCheck(pdf: Uint8Array): { status: number; out: string } {
  const { path } = tmpFile('a.pdf', pdf);
  const r = spawnSync(`${BIN}/qpdf`, ['--check', path], { encoding: 'utf8' });
  return { status: r.status ?? -1, out: (r.stdout ?? '') + (r.stderr ?? '') };
}

export function pdfinfo(pdf: Uint8Array, extra: string[] = []): string {
  const { path } = tmpFile('a.pdf', pdf);
  const r = spawnSync(`${BIN}/pdfinfo`, [...extra, path], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('pdfinfo failed: ' + r.stderr);
  return r.stdout;
}

/** Rasterise a region of page 1 to a grey PGM with poppler. Region in pixels. Returns width, height and pixels. */
export function rasterGrey(pdf: Uint8Array, dpi: number, region: { x: number; y: number; w: number; h: number }): { w: number; h: number; px: Uint8Array } {
  const { dir, path } = tmpFile('a.pdf', pdf);
  const prefix = join(dir, 'r');
  const r = spawnSync(`${BIN}/pdftoppm`, ['-r', String(dpi), '-gray', '-f', '1', '-l', '1', '-x', String(region.x), '-y', String(region.y), '-W', String(region.w), '-H', String(region.h), path, prefix], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('pdftoppm failed: ' + r.stderr);
  const buf = readFileSync(`${prefix}-1.pgm`);
  const head = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(buf.subarray(0, 40).toString('latin1'));
  if (!head) throw new Error('not a binary PGM');
  const off = head[0].length;
  return { w: Number(head[1]), h: Number(head[2]), px: new Uint8Array(buf.subarray(off)) };
}
