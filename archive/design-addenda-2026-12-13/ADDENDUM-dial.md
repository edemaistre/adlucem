# AdLucem design addendum: dial, 3D, watch, instruments, solver

Decisions for screens the kit does not draw, taken by the dial agent on 2026-12-13. Kit tokens, components and rules only: no new colour, texture or gradient. Sun orange only for shadow, now and solar time; sky blue only for date curves, information and focus. Panel buttons are secondary or ghost, since Export in the top bar is the one primary.

## 1. Dial view (`view2d/Dial2D.tsx`, `styles/dial.css`)

- Colours and widths come from the kit classes `d-cut`, `d-engrave`, `d-hour`, `d-half`, `d-decl`, `d-mark`, `d-shadow`, `d-nodus`, `d-text` (tokens `--d-*`). Screen only: the exporters never import these styles.
- Kernel `strokeMm` no longer drives screen width. Layer picks the class; hour lines use `d-half` when the IR tone is muted or the stroke is under 0.3 mm (half and other hours), `d-hour` otherwise. Furniture uses `d-mark` when muted, `d-hour` otherwise.
- A floor of 1.3 screen px (`--minw`) keeps thin lines visible at low zoom; the kit widths apply above it.
- Analemmas have no token of their own: declination colour, drawn dotted (1.7 px pitch), so they stay distinct by pattern, not by a new colour.
- Text keeps the alphabetic baseline (the exporters use it) with the kit paper halo (stroke 4, `paint-order: stroke`, 0.444 em in CSS).
- The cut outline is drawn first, filled with `--paper`, so inner lines sit on the paper. Open cut polylines keep `fill: none` (closed-polygon fix and the `closedOutline` test kept).
- The sheet is a square size container (`min(100cqw, 100cqh, 540px)`), radius 2, shadow-2. For instrument previews (`source` mode) the sheet fills the whole stage.
- Toolbar: line navigation group (previous, current line name, next) and zoom group (minus, percentage in mono, plus, divider, Fit) are portalled into the 60 px stage toolbar through `StageTools`; outside the shell they render in place. New strings `dial.group.*`, `dial.line.none`, `dial.zoom.value`, `dial.sheetSize`.
- Layers: the checkboxes became pressed `gn-toggle` pills with a line swatch (dotted for analemmas, dashed for construction). Accessible name and count unchanged; the e2e selector moved from `checkbox` to `button` with `pressed`.
- Sheet size is shown in mono under the sheet (`300 × 300 mm`).

## 2. 3D view (`modules/view3d`)

- Palette read from computed tokens (`readPalette`): background `--canvas`, plate `--paper`, outline `--d-cut`, line tones ink, accent and muted to `--d-hour`, `--d-decl`, `--d-mark`, gnomon `--ink-2`, nodus `--d-shadow`, ray and sun `--sun`. The direct light is white mixed 12 % toward `--sun`.
- three.js `Color` takes linear values: tokens go through `setRGB(r, g, b, SRGBColorSpace)`.
- Theme change: a `MutationObserver` on `data-theme` of the root calls `Engine.refreshTheme()` (palette re-read, background reset, scene rebuilt). Checked live: canvas corner pixel changes from 238,239,241 to 8,9,11 without reload.
- Tools (zoom out, zoom in, Reset view) form a `gn-group`; the fallback is a `gn-callout` with a secondary restart button. New key `view3d.tools` (module catalogue).

## 3. Dial and watch gap (`modules/watch`)

- Kit component: total in 28 px mono, 10 px bar with proportional segments, one row per contribution with a signed value. Longitude `--sun`, equation of time `--sky`.
- Two contributions are not in the kit: daylight saving uses `--ink-2`, zone rounding `--ink-3` (neutrals).
- The bar keeps the signed layout of the former stacked bar: contributions that make the watch read earlier sit left of a centre tick, later ones right. Numbers are the existing computed values. Minus signs are U+2212.
- New key `watch.total.label` (module catalogue).

## 4. Instruments panel and stage

- Kind selection: four `ChoiceCard`s in a `gn-choice-grid` (icons floor, gnomon, lines, clock; short names `dial.inst.short.*`), a one-line description (`dial.inst.what.*`) and a "Learn more" disclosure for the long text. The `instrument-select` select became cards; e2e now clicks `instrument-<kind>`.
- Place block: a chip with the place name, coordinates in mono with degree sign and hemisphere (`fmtCoord`), and a hint that the place is taken from the current dial.
- Parameters: kit `Field` with unit inside the field, hints through `describedBy`. First and last hour share a row. Reset is a ghost small button.
- Errors in `Callout` (error), unrolled note in `Callout` (info). Stakeout tables are focusable scroll regions; CSV export is a secondary small button.
- Stage: title and hint, then the true-size dial in `source` mode. Empty and error states use `gn-empty` (error hint `dial.stage.errorHint`).

## 5. Solver panel and stage

- Order: intro hint, diagram (`sd-*` classes on tokens: axes `--ink`, guides `--ink-3`, tip `--sun`), "What to measure" disclosure, stick and time zone, marks, actions, results.
- Marks: one `gn-card` per mark with date and time (mono), x and y fields in mm, remove icon button when more than two marks. Add mark is ghost small; Find the orientation is secondary.
- Results: key/value rows in mono with units, warnings in a `Callout`, alternatives, residuals table. Applying is a secondary button; success is an ok `Callout`.
- Stage: empty state "No result yet" (`dial.solver.emptyTitle`) before a run, then the sheet in the plane of the surface.

## 6. Export identity

Exporters (`packages/exporters`) import nothing from the app, its styles or the view code. All 14 gallery documents rendered and exported at HEAD (git worktree, no stash) and in the working tree: SVG, DXF, CSV and PDF sha256 identical. Script and outputs: scratchpad `dial/exporthash.mts`, `hash-head.txt`, `hash-work.txt`. First 16 hex of each:

| document | SVG | DXF | CSV | PDF |
|---|---|---|---|---|
| horizontal-lyon | 3f22e61ced5505a0 | bcaf250c4cc32f08 | 67da569173b35044 | b72c7686ae6c832a |
| horizontal-quito | 5b549c0672dddff5 | b644bf7d14e55141 | 970fc44cd347de81 | 0f6bee9b0cff6ab9 |
| horizontal-sydney | 4f4df5bf622c46ca | 5e3cc88ff99c50d8 | 4735a958c1373fc6 | 5f70a7257db72699 |
| vertical-south-lyon | 16027a0b2777d3be | 0f89c45187946ea8 | bfc981dea2763a6b | bea61315700b9b97 |
| vertical-north-facing-melbourne | 7d123e8c999b7e4d | e2d32e139cd2f530 | 8502979036df25f1 | 5f99c2eba73b80c7 |
| declining-wall-analemmas-lyon | d89ca428f99aaa1b | ad4ede9e419ef2c4 | f260f60f56e7d895 | 588b79687e9f8092 |
| inclined-declining-paris | 056926a33839e240 | f548d1d84957a4b2 | 32bcc6ecaa006e1f | 0b20e513b9c61a7d |
| polar-lisbon | 5b304718ec3b7015 | 357367463b31b606 | af7b5c00d3ab7121 | 85964804d505aa46 |
| equatorial-rome | 104b57d589b13de0 | f5f91a49298c4e45 | d35f0b13c24351e9 | 0fc3c0ca1a30a12b |
| meridian-munich | 6c5fddd70f02119d | d196b17727b9b3b2 | ed6f12445a13cfb2 | 897236578ae0d2b7 |
| circular-plate-geneva | 5a3e771bd6bac444 | 71018025997278dd | ba4ea793b1d59c07 | 9f421ded5eaeae5c |
| polygon-plate-edinburgh | b6d7801ac57f11f4 | bd86570e9af74ecd | 92fcf80d31a41a52 | 809aa614351d6729 |
| civil-time-dst-wall-lyon | 8894c61efcad58d6 | 479152e1cfd259db | f5cc289003a804f6 | df07c6787d28a02a |
| horizontal-longitude-corrected-lyon-fr | 80175dbde3b51270 | ec0a4b75f9052f7c | 2414d786c90f6c08 | f715aec75174558f |
