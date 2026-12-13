# @adlucem/exporters

Writers that turn the Drawing IR (`@adlucem/drawing`: millimetres, y up, layers, provenance on every entity) into files. Pure TypeScript with no host API: every writer takes the IR and returns a string or a `Uint8Array`, so the same code runs in a page, a worker and Node. The IR is never modified. Entity types a writer does not know (the drawing package may add some) are skipped and counted in a warnings list.

```ts
import { exportSvg, exportDxf, exportCsv, exportPdf, planTiles, gnomonTemplateIr, buildInstallSheetPdf } from '@adlucem/exporters';
```

## API

| Function | Returns | Notes |
| --- | --- | --- |
| `exportSvg(ir, opts?)`, `irToSvg(ir, opts?)` | `string` | `irToSvg` is the name the web app already imports: same writer, no `<?xml?>` declaration so it can be inlined in HTML. |
| `exportDxf(ir, opts?)` | `string` | ASCII R12 (AC1009). |
| `exportCsv(ir, opts?)` | `string` | One row per vertex. `hourLineAngles(ir)` and `hourLineAnglesCsv(ir)` give the angle table of hour lines that are rays from the dial centre. |
| `exportPdf(ir, opts?)` | `Uint8Array` | True scale, tiled (default) or a single fit page. |
| `planTiles(bounds, paper, overlap, opts?)` | `TilePlan` | The tiling planner used by the PDF writer, exported on its own. |
| `PAPER_SIZES`, `resolvePaper` | table | A5, A4, A3, A2, Letter, Legal, Tabloid, or a custom `{ name, widthMm, heightMm }`. |
| `gnomonTemplateIr(params)`, `gnomonTemplateGeometry(params)` | `DrawingIR`, numbers | Flat cut-out of a right-triangle gnomon plate with a mounting tab. |
| `buildInstallSheetPdf(info, opts?)` | `Uint8Array` | Multi-page build-and-install sheet from caller supplied strings. |
| `wrapText`, `textWidthMm` | helpers | Line breaking and widths with Helvetica AFM metrics. |

Each `export*` function has a `*Detailed` twin (`exportSvgDetailed`, `exportPdfDetailed`, ...) that returns `{ data, warnings }` (the PDF one also returns `plan` and `scale`). Every writer also accepts `warnings?: string[]`, which it appends to, and `layers?: string[]` to export a subset of layers.

Entities that are skipped: unknown `type`, a missing or non-finite number, a coordinate with absolute value of 1e15 mm or more, a polyline with no point, a circle with a negative radius, text with a non-positive height. Each kind of skip adds one warning with the count.

## Formats

### SVG

- `width` and `height` in mm, `viewBox` in mm from the IR bounds (`viewBox: 'content'` unites the bounds with every entity, `marginMm` adds a margin). User units are millimetres.
- y is flipped by writing `-y`, so there is no transform on any element.
- One `<g id="layer-NAME" inkscape:groupmode="layer" inkscape:label="NAME">` per non-empty layer, in the order hours, declination, analemma, furniture, construction, text, cut, engrave, then unknown layers. This is the layer structure Inkscape and Illustrator read.
- Polyline: `<polyline>` or `<polygon>` (closed). Circle: `<circle>`. Text: `<text>` with `font-size` in mm, `text-anchor` and `transform="rotate(-angle x y)"`.
- Provenance is a `<title>` child (`label [kind]`); the entity id is `data-id`.
- Stroke width in mm from `style.strokeMm` (default 0.25), `stroke-dasharray` from `style.dash`. Tones map to colours through `tones: { ink, accent, muted }` (defaults `#111111`, `#b3261e`, `#8a8a8a`). An entity without tone on the `cut` layer is `#ff0000` (laser convention), anywhere else ink.
- Numbers use a fixed 4 decimals by default (`precision`), no exponents, no `-0`: the rounding error is at most 5e-5 mm.

### DXF

- Release 12, ASCII, CRLF line ends, group codes and values only (no binary, no handles). Chosen for reach: every CAD, CAM and laser package reads R12. `LWPOLYLINE` does not exist in R12 and R2000 is not written.
- Header: `$ACADVER AC1009`, `$EXTMIN`, `$EXTMAX`, `$LIMMIN`, `$LIMMAX`, `$MEASUREMENT 1`, `$INSUNITS 4`. R12 has no unit variable, so the last two are advisory: units are millimetres and coordinates are the IR coordinates, y up, unchanged.
- One DXF layer per IR layer in use (name in upper case, forbidden characters replaced by `_`, `layerName` option to override) plus layer `0`, each with an ACI colour (`aci` option; defaults hours 7, declination 5, analemma 3, furniture 8, construction 9, text 7, cut 1, engrave 4). Entities are colour BYLAYER.
- Two-point open polylines are `LINE`; other polylines are `POLYLINE` with `VERTEX` and `SEQEND` (flag 1 when closed); circles are `CIRCLE`; text is `TEXT` with height (group 40), rotation (50) and alignment (72 with the alignment point in 11/21: 1 centre, 2 right, baseline vertical alignment).
- Dash patterns become line types `GN_DASH_n` defined in the LTYPE table.
- Not written: stroke width (R12 has no line weight; the SVG and PDF carry it). The `heightMm` of a text entity is written as DXF text height and as SVG `font-size` and PDF font size, so it is a nominal size, not a measured cap height.
- Text is ASCII only: the degree and plus-minus signs are `%%d` and `%%p`, `%` is `%%037`, every other non-ASCII character is `\U+XXXX`.

### CSV

Header `entity_id,layer,kind,label,index,x_mm,y_mm` followed (default) by `entity_type,radius_mm,text`. Polyline: one row per point, `index` from 0. Circle: one row with the centre and `radius_mm`. Text: one row with the anchor position and the string. RFC 4180 quoting, CRLF, `.` decimal separator, 6 decimals by default. Cells are not escaped against spreadsheet formula injection.

`hourLineAngles(ir, { centre, toleranceMm })` returns, for each entity of kind (or family) `hour` whose points are collinear with the centre, `angleFromXDeg` (counter-clockwise from +x), `angleFromUpClockwiseDeg` (clockwise from +y), the length and the hour angle from the provenance. Other hour entities are listed in `skipped`.

### PDF

- Own writer, no library (ADR-0006): PDF 1.4, classic xref table with byte-exact offsets, base-14 Helvetica and Helvetica-Bold with WinAnsi encoding, content streams deflated with fflate (`compress: false` for readable streams).
- 1 user unit is 1/72 inch and 1 mm is exactly 72/25.4 points. The MediaBox is computed from the paper size in mm with that factor (A4 is 595.2756 x 841.8898 pt, Letter is 612 x 792 pt). Coordinates are written in points with 4 decimals (error under 2e-5 mm). There is no scaling matrix.
- Tiled mode (default, true scale 1:1). Each sheet has a drawing window of (sheet width - 2 margin) by (sheet height - 2 margin - strip). Defaults: margin 10 mm, strip 24 mm, overlap 10 mm, auto orientation (the one needing fewer sheets, portrait on a tie). Neighbouring windows overlap by exactly the overlap, tiles are numbered row-major from the top-left, and the grid is centred on the area (IR bounds united with all entities, plus 2 mm padding; `area: 'bounds'`, `padMm` to change). Page position in mm is `margin + (x - window left)`, so every tile is an exact translation of the drawing.
- On every sheet: the drawing clipped to its window, registration crosses at the four corners of the window, the label `Sheet 2 of 6 (column 2, row 1)`, the scale statement `1:1, print at 100%, do not fit to page`, and a calibration ruler of exactly 100 mm (a baseline and 11 ticks every 10 mm with numerals, drawn inside the marked-content section `/GnomonRuler`, with the line width centred on the tick axes). Labels can be replaced through `labels` (for translation).
- Fit mode (`mode: 'fit'`): one page, scaled by a single factor (never above 1:1 unless `allowEnlarge`), printing `Preview at 1:N. Not a true-scale print: use the tiled export for 1:1.` and a bar of 100 mm of the drawing at that scale.
- No clock: `/CreationDate` is written only when `creationDate` (ISO 8601 UTC text) is passed in; there is no ModDate and no document id. Identical input gives identical bytes.
- Circles are 16 Bezier arcs whose junctions lie exactly on the circle (radial error below 7e-8 of the radius).
- Limits: more sheets than `maxTiles` (400) throws a `RangeError`; text characters outside Windows-1252 print as `?` and are counted in the warnings; text widths use advance widths without kerning.

### Gnomon template

`gnomonTemplateIr({ baseMm, styleAngleDeg, tab: { widthMm, lengthMm, offsetMm? }, holeDiameterMm?, label? })`: right angle at the origin, base along +x, vertical edge along +y, style edge from `(baseMm, 0)` to `(0, baseMm * tan(styleAngleDeg))`, mounting tab below the base. One closed counter-clockwise polyline on `cut`, an optional hole (circle on `cut`) and an optional label (text on `engrave`). It goes through the same writers as the dial.

### Build-and-install sheet

`buildInstallSheetPdf(info)` lays out title, place, orientation, a dimensions list, the style angle, numbered alignment steps, how-to-read paragraphs and an equation-of-time table (header repeated on each page) over as many pages as needed (A4 by default). Every string, headings included, comes from the `info` object, so the caller chooses the language; the footer takes `{page}` and `{pages}`. Line breaking uses the Helvetica advance widths of the Adobe AFM files.

## Font metrics

`src/pdf/metrics.ts` is generated by `scripts/gen-afm-metrics.py` from Adobe's `Helvetica.afm` and `Helvetica-Bold.afm` (core 14 set; the copy used is the unmodified one shipped in matplotlib's `mpl-data/fonts/pdfcorefonts`, which carries Adobe's licence permitting copying and distribution with the copyright notices kept). The SHA-256 of each AFM file is recorded in the header of the generated file. Glyph names are mapped to WinAnsi codes through the Adobe Glyph List (fontTools). No width was typed by hand. To regenerate: `python3 scripts/gen-afm-metrics.py <dir with the AFM files> > src/pdf/metrics.ts`.

## Verification

Run `pnpm exec vitest run packages/exporters` from the repository root (about 2 s). Readers used in the tests share no code with the writers (they are in `test/helpers`):

- `parse-svg.ts`, `parse-dxf.ts`, `parse-pdf.ts`: independent mini-parsers. The PDF one reads the xref table and checks each offset, inflates streams, interprets the path, clip, colour, dash, text and marked-content operators with its own matrix handling.
- `pdfjs.ts`: the pdfjs-dist operator list (legacy build, Node) measures the ruler paths and reads the text of each page.
- `tools.ts`: `qpdf --check`, `pdfinfo`, and `pdftoppm -r 600 -gray` (Poppler under `/opt/homebrew/bin`; those tests are skipped only when the binary is missing).
- jsdom parses the SVG as XML to prove it is well-formed.

`test/scale.gate.test.ts` holds the Gate 3 scale-truth tests:

- E.4: the ruler of every sheet of six layouts (A4 portrait and auto, A3 landscape, Letter, a custom 500 x 650 mm sheet, A5) is 100.00 +- 0.05 mm, by the content parser and by pdfjs, compressed and not. A Poppler raster at 600 dpi gives the 11 tick centroids and their span.
- E.5: SVG, DXF and tiled PDF coordinates equal the IR within 1e-4 mm on a synthetic dial, and on random drawings by property test with fast-check (200 runs for SVG and DXF, 40 for PDF). Text position and size in the PDF are checked too.
- E.6: tiles are reassembled from the page labels and the sheet geometry alone (not from `planTiles`) and compared with the IR, including vertices in the overlap zones.

Other files: `tiling.test.ts` (hand computed plan plus properties: coverage, exact overlap, minimal count, row-major numbering), `determinism.test.ts`, `robustness.test.ts` (empty IR, unknown entities on a deep-frozen IR, invalid numbers, huge coordinates, special characters in XML, DXF and PDF strings), `template.test.ts` (analytic geometry), `install-sheet.test.ts`.

One-off checks run outside the test suite: `scripts/measure.ts` prints the measured numbers (content parser and pdfjs ruler 100.00001 mm, Poppler at 600 dpi 99.991 mm, SVG max error 5.0e-5 mm, DXF 5.0e-7 mm, PDF 2.3e-5 mm on the synthetic dial). The DXF output was also read by ezdxf 1.4.5 (version AC1009, no audit error) and opened by LibreOffice (renders all layers, layer colours kept). The SVG was rendered by headless Chromium at the expected size (1209.4 x 831.5 px for 320 x 220 mm at 96 dpi). The tests use only a synthetic IR built in the test helpers, not the real renderer.

`pnpm --filter @adlucem/exporters typecheck` checks `src`. `tsc -p packages/exporters/tsconfig.test.json` also checks the tests and scripts.

## Known limits

- Not tested: opening the files in Illustrator, AutoCAD or a laser controller, and printing on paper (the ruler on a real print is an owner check in `docs/MORNING_REVIEW.md`).
- DXF carries no line weights or fills; text is not boxed; `\U+XXXX` text escapes are read by recent CAD programs and by LibreOffice but a strict R12 program may show them literally.
- The PDF has no layers (optional content), no embedded fonts (base-14 fonts, so non-Latin text is not supported) and no kerning.
- XLSX is not produced (ADR-0006).
