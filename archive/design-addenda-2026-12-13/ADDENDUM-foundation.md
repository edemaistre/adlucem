# AdLucem design system: foundation addendum

Date: 2026-12-13. Scope: steps 1, 2 and 7 of `design/adlucem-design-system-0.1-source/INSTRUCTIONS.md` (tokens and fonts, base components, themes), plus the retirement of the three former looks. The kit under `design/adlucem-design-system-0.1-source/` is unchanged. Where `DESIGN_SYSTEM.md` and a mockup differ, the document wins.

Files: `apps/web/src/styles/{fonts,tokens,components,app,shell,guided,dial,instruments}.css`, `apps/web/src/theme.ts`, `apps/web/src/components/*`, `apps/web/src/i18n/*.foundation.ts`, `design/tools/contrast-report.ts`.

## 1. Bugs fixed in the kit CSS (`css/gnomon.css`)

1. Tokens and base rules were scoped to `.gn`. They now sit on `:root` (light) and `:root[data-theme="dark"]`; `html`/`body` carry the font and the background. `color-scheme` follows the theme so native controls and scrollbars match.
2. `.gn-switch` could never render inside the kit's own markup: `.gn-check > input[type="checkbox"]` (specificity 0,2,1) forced 16 x 16 px over `.gn-switch` (0,1,0), leaving a round dot. The rule now excludes `.gn-switch`.
3. `.gn-switch` hard-coded `#fff` and `rgba(0,0,0,.25)`. The thumb now uses `--thumb` (light: `--surface`, dark: `--ink-2`, so the thumb stays visible on the dark track) and `--shadow-1`. Checked state uses `--on-ink`. The thumb offset uses logical properties and mirrors under `dir="rtl"`.
4. `.gn-btn[disabled]{pointer-events:none}` removed the tooltip and the `title` of a disabled button. Disabled buttons keep pointer events, lose only their hover, and show `cursor: not-allowed`. `aria-disabled="true"` is styled the same.
5. `.gn-step:hover` kept the resting `--ink-3` text over the hover fill (4.18:1 when pressed in light). Hover now raises the text to `--ink-2`.
6. `.gn-range::-moz-range-thumb` was 13 px (14 px for the time slider) against 16 px (18 px) in WebKit. Both engines now use 16 and 18 px, with `box-sizing: border-box`.
7. `.gn-input:focus` drew the ring inset with a transparent border (`outline-offset:-1px`), against the rule "2 px `--focus`, offset 2 px". Inputs now use the global `:focus-visible` rule like every other control.
8. `.gn-input` had a fixed height, so a textarea could not be built from it. `.gn-textarea` sets `height:auto`, 72 px minimum, vertical resize.
9. The kit drew the select chevron with inline styles in the mockup only. `.gn-select` (`appearance:none`, end padding 32 px) and the `SelectInput` component (chevron icon inside `.gn-inwrap`) make it a component. `.gn-has-unit` carries the 44 px end padding of a field with a unit.
10. Physical `left`, `right` and `text-align:left` replaced by `inset-inline-*` and `text-align:start`, so the layout mirrors under `dir="rtl"` (the application already supports it).
11. Transitions used `.15s` literals and ran under `prefers-reduced-motion`. They now read `--dur` (150 ms), only on color, background, border, opacity and the switch thumb, and are switched off (`transition:none`, `animation:none`) when the user asks for reduced motion. The test `feature-a11y-i18n` ("no animation runs") counts running animations, so the rule is `none`, not a near-zero duration.
12. `.gn-readout` selects its children by position (`span:first-child`, `span:last-child`). Kept as is; the `Readout` component always renders the label then the value.
13. `.gn-dialog` was only a surface class. It is now the layout of the native `<dialog>`: padding 0, width `min(40rem, 100vw - 32px)`, `--wide` variant 56 rem, flex column with head, scrolling body and an optional footer, backdrop `--scrim`.

Two light token values changed to reach 4.5:1 on every surface where text can sit (section 4): `--sun-ink` `#B8470A` to `#B5460A`, `--ok` `#15803D` to `#147A3A`. Dark values are the kit's.

## 2. Gaps designed (the kit is silent)

Only kit tokens, components and rules were used: no new hue, no gradient, no texture, one primary button per window, sun orange only for shadow, now and solar time, sky blue only for date curves, information and focus.

| Gap | Decision |
|---|---|
| Scrim behind a dialog | New token `--scrim`: ink at 42 % (light), black at 62 % (dark). Same hue as the shadows. |
| Switch thumb | New alias token `--thumb`, no new colour (see bug 3). |
| Disabled | Opacity 38 % (the kit's value for buttons) extended to inputs, selects, ranges, switches, checkboxes, segmented buttons and choice cards. `cursor: not-allowed`. Not part of the contrast requirement (WCAG exempts inactive components). |
| Loading | Button: `aria-busy="true"`, the label stays, the click is ignored, a 14 px ring pulses in front (opacity only, 1 s, no rotation). The button is not `disabled`, so focus is kept. `.gn-skeleton` is a `--well` bar pulsing in opacity, for panels that wait for data. Both are static under reduced motion. |
| Error | `aria-invalid="true"` on the control (border `--danger`) plus a `gn-error` message with `role="alert"` under the field. Colour never carries the error alone. `Callout kind="error"` uses a 1 px `--danger` ring with an info icon, on `--surface`. |
| Success | `Callout kind="ok"` with a check icon and a 1 px `--ok` ring. `Toast` carries a check icon. |
| Indeterminate | Native checkbox (`accent-color: --ink`), the `indeterminate` prop of `Checkbox` sets the DOM property. |
| Read-only | `.gn-input[readonly]` takes `--bg` as fill; the border is unchanged. |
| Focus-within | The label of a field turns from `--ink-2` to `--ink` while a control inside has focus. The ring itself is the global 2 px `--focus`, offset 2 px. |
| Hint and error ids | `Field` renders `${id}-help` and `${id}-err`; `describedBy()` builds `aria-describedby`, including the unit (`${id}-unit`) so a screen reader hears "mm". |
| Unit | In `gn-unit` inside the field (kit), not in the label. The accessible name of a number field is therefore the bare label. The e2e helper already accepts both. |
| Checkbox and switch hints | The hint sits under the label row, outside the `<label>`, aligned with the text (26 px, 42 px for a switch), so the accessible name is not polluted by the hint. |
| Tooltip | Hover (mouse and pen only) after 400 ms, immediately on keyboard focus (`:focus-visible`), closed by Escape or blur, `role="tooltip"` and `aria-describedby` on the child, shifted sideways to stay inside the viewport. Under `(hover: none)` the tooltip is not rendered: a touch screen has no hover and no long-press, so every icon button carries its own `aria-label`, which stays the rule. |
| Toast | `ToastProvider` + `useToast()`, region `role="status"` `aria-live="polite"`, bottom centre, 2 to 4 s, at most three at once, fade 150 ms. |
| Empty state | `.gn-empty`: a 24 px icon in `--ink-3`, a `gn-h` title, a `gn-hint` line. No illustration. |
| Dialog footer | Optional `footer` prop, right-aligned, where the one primary button of the dialog goes. |
| Icon button size | 18 px icon in a 36 px button, 28 px compact. With a label: 16 px. Rail: 20 px. Choice card: 22 px. |
| Coarse pointer | `--h-control`, `--h-compact` and `--h-seg` become 44 px; the checkbox row grows to 44 px. |
| Titlebar | `--titlebar-inset-left` and `--titlebar-inset-right` are 0 px on the web. No native wrapper exists in the repository, so nothing sets them yet (78 px macOS left, 138 px Windows and Linux right once one does). The interim header already pads with them. |
| Forced colors | Pressed segmented buttons, rail item, step, toggle and checked switch get a `Highlight` outline. |
| Logo | `Logo` component on tokens: ring and dot `--ink`, shadow `--sun`. Same drawing as `icons/_logo.svg`; it follows the theme. |

Not designed here (other agents' areas): instruments panel and stage, solver panel, orientation finder, documents and export contents, the 3D and watch views, the long French and pseudo-locale labels in the rail, tablet and phone layouts.

## 3. Theme

`useTheme()` returns `{ choice, resolved, setChoice }`. Choices: `light`, `dark`, `system` (default). `data-theme` on `<html>` always holds the resolved value. System follows `prefers-color-scheme` live through a `matchMedia` listener (one listener, however many times `initTheme()` runs). `color-scheme` is set on `<html>` and in `<meta name="color-scheme">`. The choice is stored under `adlucem.theme`; `?theme=light|dark|system` wins over it and is not stored. Any other value (the names the retired looks stored, or garbage) is ignored without error. The former key `gnomon.theme` is not read. A small inline script in `index.html` sets `data-theme` before the first paint; `theme.test.ts` runs it and compares it with `theme.ts`.

Exports (PDF, SVG, DXF) never read the screen theme and keep their colours.

## 4. Contrast (WCAG 2.x, computed from `tokens.css` by `design/tools/contrast-report.ts`, enforced by `styles/tokens.test.ts`)

Method: relative luminance per WCAG 2.x. Hover and press fills (ink at 5 % and 9 % in light, white at 6 % and 10 % in dark) are composited over each surface before computing. Text must reach 4.5:1, 11 px labels included. Non-text elements must reach 3:1.

Token changes (old to new, minimal darkening of each channel until every pair passes):

| Token | Theme | Old | New | Why |
|---|---|---|---|---|
| `--sun-ink` | light | `#B8470A` | `#B5460A` | 4.43:1 on `--well` (chip background) |
| `--ok` | light | `#15803D` | `#147A3A` | 4.17:1 on `--well`, 4.36:1 on `--canvas` |

Pairs that were left out on purpose, with the rule that makes them safe:

- `--ink-3` on a hover or press fill: no such pair exists. Resting `--ink-3` text rises to `--ink-2` (steps) or `--ink` (rail, toggles) on hover. Pressed over `--bg` it would be 4.18:1.
- `--sun` as text: forbidden by the kit. Text uses `--sun-ink`.
- Text on `--sky`: not used; `--sky` is an icon and a line colour (on `--sky-soft` it is 4.52:1 anyway).

Known deviations of the kit that were not changed because they are look decisions, reported for the owner:

- The border of fields, selects and the slider track (`--line-strong`) is about 1.55:1 against `--surface` in both themes (WCAG 1.4.11 asks 3:1 for the boundary of a component). Labels, the 36 px height and the focus ring keep the fields identifiable. Darkening `--line-strong` to roughly `#8A909C` would fix it at the price of a heavier look.
- The construction line `--d-half` is 1.88:1 (light) and 2.21:1 (dark) on the paper. It is a faint construction stroke distinguished by weight and tone from the other lines; it carries no information that is not also in the hour lines.

Results (text, minimum of each theme): light 4.51 (`--ok` on `--well`), dark 5.76 (`--ink-3` on `--surface`). Non-text: focus ring at least 4.30:1 on any surface, `--sun` 3.06:1 on paper and surface (light), dial strokes except `--d-half` at least 3.06:1.

Full tables follow (every pair that occurs in the interface).


### light: text (min 4.5)

| Text | On | Ratio | Min | |
|---|---|---|---|---|
| ink | bg | 16.90 | 4.5 | pass |
| ink | surface | 18.58 | 4.5 | pass |
| ink | well | 15.45 | 4.5 | pass |
| ink | canvas | 16.15 | 4.5 | pass |
| ink | paper | 18.58 | 4.5 | pass |
| ink | sky-soft | 16.25 | 4.5 | pass |
| ink | sun-soft | 16.69 | 4.5 | pass |
| ink-2 | bg | 8.35 | 4.5 | pass |
| ink-2 | surface | 9.18 | 4.5 | pass |
| ink-2 | well | 7.63 | 4.5 | pass |
| ink-2 | canvas | 7.98 | 4.5 | pass |
| ink-2 | paper | 9.18 | 4.5 | pass |
| ink-3 | bg | 5.03 | 4.5 | pass |
| ink-3 | surface | 5.53 | 4.5 | pass |
| ink-3 | well | 4.60 | 4.5 | pass |
| ink-3 | canvas | 4.81 | 4.5 | pass |
| ink-3 | paper | 5.53 | 4.5 | pass |
| on-ink | ink | 18.58 | 4.5 | pass |
| sun-ink | bg | 4.97 | 4.5 | pass |
| sun-ink | surface | 5.46 | 4.5 | pass |
| sun-ink | well | 4.54 | 4.5 | pass |
| sun-ink | canvas | 4.75 | 4.5 | pass |
| sun-ink | paper | 5.46 | 4.5 | pass |
| sun-ink | sun-soft | 4.90 | 4.5 | pass |
| danger | bg | 5.11 | 4.5 | pass |
| danger | surface | 5.62 | 4.5 | pass |
| danger | well | 4.67 | 4.5 | pass |
| danger | canvas | 4.89 | 4.5 | pass |
| danger | paper | 5.62 | 4.5 | pass |
| ok | bg | 4.93 | 4.5 | pass |
| ok | surface | 5.42 | 4.5 | pass |
| ok | well | 4.51 | 4.5 | pass |
| ok | canvas | 4.71 | 4.5 | pass |
| ok | paper | 5.42 | 4.5 | pass |
| sky | bg | 4.70 | 4.5 | pass |
| sky | surface | 5.17 | 4.5 | pass |
| sky | paper | 5.17 | 4.5 | pass |
| sky | sky-soft | 4.52 | 4.5 | pass |
| ink | hover over bg | 15.28 | 4.5 | pass |
| ink | hover over surface | 16.77 | 4.5 | pass |
| ink | hover over canvas | 14.61 | 4.5 | pass |
| ink | hover over well | 13.98 | 4.5 | pass |
| ink-2 | hover over bg | 7.55 | 4.5 | pass |
| ink-2 | hover over surface | 8.29 | 4.5 | pass |
| ink-2 | hover over canvas | 7.22 | 4.5 | pass |
| ink-2 | hover over well | 6.91 | 4.5 | pass |
| ink | press over bg | 14.05 | 4.5 | pass |
| ink | press over surface | 15.41 | 4.5 | pass |
| ink | press over canvas | 13.44 | 4.5 | pass |
| ink | press over well | 12.87 | 4.5 | pass |
| ink-2 | press over bg | 6.94 | 4.5 | pass |
| ink-2 | press over surface | 7.61 | 4.5 | pass |
| ink-2 | press over canvas | 6.64 | 4.5 | pass |
| ink-2 | press over well | 6.36 | 4.5 | pass |

### light: non-text (min 3)

| Element | On | Ratio | Min | |
|---|---|---|---|---|
| focus | bg | 4.70 | 3 | pass |
| focus | surface | 5.17 | 3 | pass |
| focus | canvas | 4.49 | 3 | pass |
| focus | well | 4.30 | 3 | pass |
| focus | paper | 5.17 | 3 | pass |
| sun | surface | 3.06 | 3 | pass |
| sun | paper | 3.06 | 3 | pass |
| d-cut | paper | 18.58 | 3 | pass |
| d-hour | paper | 18.58 | 3 | pass |
| d-decl | paper | 5.17 | 3 | pass |
| d-shadow | paper | 3.06 | 3 | pass |
| d-engrave | paper | 3.21 | 3 | pass |
| d-mark | paper | 3.21 | 3 | pass |
| d-text | paper | 18.58 | 3 | pass |

### dark: text (min 4.5)

| Text | On | Ratio | Min | |
|---|---|---|---|---|
| ink | bg | 17.23 | 4.5 | pass |
| ink | surface | 15.70 | 4.5 | pass |
| ink | well | 17.23 | 4.5 | pass |
| ink | canvas | 17.78 | 4.5 | pass |
| ink | paper | 16.17 | 4.5 | pass |
| ink | sky-soft | 14.45 | 4.5 | pass |
| ink | sun-soft | 14.92 | 4.5 | pass |
| ink-2 | bg | 10.34 | 4.5 | pass |
| ink-2 | surface | 9.42 | 4.5 | pass |
| ink-2 | well | 10.34 | 4.5 | pass |
| ink-2 | canvas | 10.67 | 4.5 | pass |
| ink-2 | paper | 9.71 | 4.5 | pass |
| ink-3 | bg | 6.32 | 4.5 | pass |
| ink-3 | surface | 5.76 | 4.5 | pass |
| ink-3 | well | 6.32 | 4.5 | pass |
| ink-3 | canvas | 6.52 | 4.5 | pass |
| ink-3 | paper | 5.93 | 4.5 | pass |
| on-ink | ink | 17.23 | 4.5 | pass |
| sun-ink | bg | 9.40 | 4.5 | pass |
| sun-ink | surface | 8.57 | 4.5 | pass |
| sun-ink | well | 9.40 | 4.5 | pass |
| sun-ink | canvas | 9.70 | 4.5 | pass |
| sun-ink | paper | 8.82 | 4.5 | pass |
| sun-ink | sun-soft | 8.14 | 4.5 | pass |
| danger | bg | 6.96 | 4.5 | pass |
| danger | surface | 6.34 | 4.5 | pass |
| danger | well | 6.96 | 4.5 | pass |
| danger | canvas | 7.18 | 4.5 | pass |
| danger | paper | 6.53 | 4.5 | pass |
| ok | bg | 11.08 | 4.5 | pass |
| ok | surface | 10.09 | 4.5 | pass |
| ok | well | 11.08 | 4.5 | pass |
| ok | canvas | 11.43 | 4.5 | pass |
| ok | paper | 10.39 | 4.5 | pass |
| sky | bg | 8.09 | 4.5 | pass |
| sky | surface | 7.37 | 4.5 | pass |
| sky | paper | 7.59 | 4.5 | pass |
| sky | sky-soft | 6.78 | 4.5 | pass |
| ink | hover over bg | 15.14 | 4.5 | pass |
| ink | hover over surface | 13.38 | 4.5 | pass |
| ink | hover over canvas | 15.90 | 4.5 | pass |
| ink | hover over well | 15.14 | 4.5 | pass |
| ink-2 | hover over bg | 9.09 | 4.5 | pass |
| ink-2 | hover over surface | 8.03 | 4.5 | pass |
| ink-2 | hover over canvas | 9.54 | 4.5 | pass |
| ink-2 | hover over well | 9.09 | 4.5 | pass |
| ink | press over bg | 13.49 | 4.5 | pass |
| ink | press over surface | 11.79 | 4.5 | pass |
| ink | press over canvas | 14.28 | 4.5 | pass |
| ink | press over well | 13.49 | 4.5 | pass |
| ink-2 | press over bg | 8.10 | 4.5 | pass |
| ink-2 | press over surface | 7.08 | 4.5 | pass |
| ink-2 | press over canvas | 8.57 | 4.5 | pass |
| ink-2 | press over well | 8.10 | 4.5 | pass |

### dark: non-text (min 3)

| Element | On | Ratio | Min | |
|---|---|---|---|---|
| focus | bg | 8.09 | 3 | pass |
| focus | surface | 7.37 | 3 | pass |
| focus | canvas | 8.35 | 3 | pass |
| focus | well | 8.09 | 3 | pass |
| focus | paper | 7.59 | 3 | pass |
| sun | surface | 7.50 | 3 | pass |
| sun | paper | 7.72 | 3 | pass |
| d-cut | paper | 16.17 | 3 | pass |
| d-hour | paper | 16.17 | 3 | pass |
| d-decl | paper | 7.59 | 3 | pass |
| d-shadow | paper | 7.72 | 3 | pass |
| d-engrave | paper | 3.75 | 3 | pass |
| d-mark | paper | 3.75 | 3 | pass |
| d-text | paper | 16.17 | 3 | pass |
