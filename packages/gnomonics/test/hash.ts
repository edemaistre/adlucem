/** Prints the SHA-256 of the canonical serialisation of a fixed dial: used to prove determinism across processes. */
import { createHash } from 'node:crypto';
import { serializeIR } from '@adlucem/drawing';
import { render } from '../src/index.ts';
import { fullDoc } from './helpers.ts';

export function fixedDoc() {
  const d = fullDoc({ lat: 33, lon: -112, An: 200, tau: 70, rho: 5 });
  d.time.leapCycleMean = true;
  d.lines.sidereal.enabled = true;
  return d;
}

if (process.argv[1] && process.argv[1].endsWith('hash.ts')) {
  process.stdout.write(createHash('sha256').update(serializeIR(render(fixedDoc()))).digest('hex'));
}
