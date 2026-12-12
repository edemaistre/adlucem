// Writes sample outputs for a visual check. Run: pnpm exec tsx packages/exporters/scripts/render-samples.ts <outdir>
import { writeFileSync } from 'node:fs';
import { buildInstallSheetPdf, exportPdf, exportSvg, gnomonTemplateIr } from '../src/index.ts';
import { installInfo } from '../test/helpers/install-info.ts';
import { syntheticIr } from '../test/helpers/synthetic.ts';

const out = process.argv[2]!;
writeFileSync(`${out}/install-fr.pdf`, buildInstallSheetPdf(installInfo('fr', 6, 30)));
writeFileSync(`${out}/install-en.pdf`, buildInstallSheetPdf(installInfo('en')));
writeFileSync(`${out}/fit.pdf`, exportPdf(syntheticIr(3, [900, 700]), { mode: 'fit' }));
const t = gnomonTemplateIr({ baseMm: 120, styleAngleDeg: 45.76, tab: { widthMm: 24, lengthMm: 15 }, holeDiameterMm: 4, label: '45.76 deg' });
writeFileSync(`${out}/gnomon.pdf`, exportPdf(t, { paper: 'A4', orientation: 'portrait' }));
writeFileSync(`${out}/gnomon.svg`, exportSvg(t));
