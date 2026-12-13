/** Prints the contrast table of apps/web/src/styles/tokens.css as markdown. Run: pnpm exec tsx design/tools/contrast-report.ts */
import { readFileSync } from 'node:fs';
import { graphicPairs, readTokens, textPairs } from '../../apps/web/src/styles/contrast.ts';

const css = readFileSync(new URL('../../apps/web/src/styles/tokens.css', import.meta.url), 'utf8');
for (const theme of ['light', 'dark'] as const) {
  const t = readTokens(css, theme);
  const row = (p: { fg: string; bg: string; ratio: number; min: number; ok: boolean }): string => `| ${p.fg} | ${p.bg} | ${p.ratio.toFixed(2)} | ${p.min} | ${p.ok ? 'pass' : 'FAIL'} |`;
  console.log(`\n### ${theme}: text (min 4.5)\n\n| Text | On | Ratio | Min | |\n|---|---|---|---|---|`);
  for (const p of textPairs(t)) console.log(row(p));
  console.log(`\n### ${theme}: non-text (min 3)\n\n| Element | On | Ratio | Min | |\n|---|---|---|---|---|`);
  for (const p of graphicPairs(t)) console.log(row(p));
}
