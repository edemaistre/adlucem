# AdLucem design system: extensions to the kit

Date: 2026-12-13. The kit (`adlucem-design-system-0.1-source/`) is partial. It shows the Expert shell, the Guided flow, foundations and components. This document records what the kit did not cover and how each gap was designed, which kit bugs were fixed, and how the tokens are used. Where `DESIGN_SYSTEM.md` and a mockup differ, the document wins. The source folder is untouched.

Ground rules for every gap: kit tokens, components and rules only. No new hue, no texture, no gradient. One primary button per window. Sun orange only for shadow, now and solar time. Sky blue only for date curves, information and focus. Screen theme never affects PDF, SVG or DXF exports. The class prefix `gn-` stays as the internal prefix, and kit files keep the name Gnomon; everything a user can read says AdLucem.

Token use: the app's tokens are in `apps/web/src/styles/tokens.css` (copy in `adlucem-design-system/tokens.css`). Two light values differ from the kit (`--sun-ink` `#B5460A`, `--ok` `#147A3A`, for 4.5:1 text contrast) and three tokens were added: `--scrim`, `--thumb`, and `--titlebar-inset-left` / `--titlebar-inset-right` (0 px on the web). Components read tokens only; no hard-coded colours remain in the screens covered here (see open items for the exceptions).

Contents: 1 Foundation, 2 Shell, 3 Guided, 4 Dial and instruments. Each part below is the record written by the agent that built it.


---

<!-- source (archived in archive/design-addenda-2026-12-13/): ADDENDUM-foundation.md -->

## AdLucem design system: foundation addendum

Date: 2026-12-13. Scope: steps 1, 2 and 7 of `design/adlucem-design-system-0.1-source/INSTRUCTIONS.md` (tokens and fonts, base components, themes), plus the retirement of the three former looks. The kit under `design/adlucem-design-system-0.1-source/` is unchanged. Where `DESIGN_SYSTEM.md` and a mockup differ, the document wins.

Files: `apps/web/src/styles/{fonts,tokens,components,app,shell,guided,dial,instruments}.css`, `apps/web/src/theme.ts`, `apps/web/src/components/*`, `apps/web/src/i18n/*.foundation.ts`, `design/tools/contrast-report.ts`.

### 1. Bugs fixed in the kit CSS (`css/gnomon.css`)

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

### 2. Gaps designed (the kit is silent)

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

### 3. Theme

`useTheme()` returns `{ choice, resolved, setChoice }`. Choices: `light`, `dark`, `system` (default). `data-theme` on `<html>` always holds the resolved value. System follows `prefers-color-scheme` live through a `matchMedia` listener (one listener, however many times `initTheme()` runs). `color-scheme` is set on `<html>` and in `<meta name="color-scheme">`. The choice is stored under `adlucem.theme`; `?theme=light|dark|system` wins over it and is not stored. Any other value (the names the retired looks stored, or garbage) is ignored without error. The former key `gnomon.theme` is not read. A small inline script in `index.html` sets `data-theme` before the first paint; `theme.test.ts` runs it and compares it with `theme.ts`.

Exports (PDF, SVG, DXF) never read the screen theme and keep their colours.

### 4. Contrast (WCAG 2.x, computed from `tokens.css` by `design/tools/contrast-report.ts`, enforced by `styles/tokens.test.ts`)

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


#### light: text (min 4.5)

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

#### light: non-text (min 3)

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

#### dark: text (min 4.5)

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

#### dark: non-text (min 3)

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

---

<!-- source (archived in archive/design-addenda-2026-12-13/): ADDENDUM-shell.md -->

## Addendum: shell (top bar, rail, panel, stage frame, time bar, dialogs)

Scope: INSTRUCTIONS steps 3, 4 (frame and time bar), 8, 9 and the Expert part of 5.x, with the table of section 6. Files: `App.tsx`, `panels/{TopBar,Menu,ExpertPanel,TimeBar,ViewTabs,DocumentsPanel,documentLibrary,ExportsPanel,AboutDialog,PlacePanel}`, `state/hooks.tsx` (additions), `styles/shell.css`, `i18n/{en,fr}.shell.ts`. The class prefix is `gn-`. New colours: none.

### 1. Where the kit is silent, and what was decided

| Screen or part | Decision |
|---|---|
| Document menu | Button with name, place in grey and a chevron. It opens a menu (`role="menu"`) with Documents and About and data. The menu is a new component (`Menu.tsx`, WAI-ARIA menu button): arrows, Home, End, Escape, outside click. Choosing an item closes the menu, gives focus back to the button, then opens the dialog, so the dialog returns focus to the document button. |
| Theme button | Icon button (`contrast` icon) that opens a three-item radio menu Light, Dark, System. The accessible name carries the current choice. A cycling button was rejected: three states without a visible current value. |
| Language button | The two-letter code with a chevron. A native `<select>` (testid `locale`, id `locale`) sits over it, invisible and full size, so the platform list opens and every existing selector (`selectOption`, option count 2, `toHaveValue`) is unchanged. The pseudo-locale is still not listed. |
| Share | Secondary button. It copies the share link and shows the toast "Link copied". If the clipboard is refused or the link is too long, it opens the Documents dialog, where the link field is. |
| Export | Primary in Expert and on the last guided step, secondary in Guided before that (kit 5.6). It opens the Export dialog (`wide`), which hosts `ExportsPanel` (primary download button inside the dialog, since the top bar is inert while it is open). Dialog state: `useExportDialog()` in `state/hooks.tsx`, held per store, not in the document or UI state. |
| Rail | Nine buttons in the former order, `aria-current="true"` on the active one, roving tabindex, arrows and Home/End move and activate (as the former tabs did), a plain button also works. Icon mapping: Place `pin`, Wall `wall`, Outline `contour`, Gnomon `gnomon`, Time `clock`, Lines `lines`, Layout `layout`, Instruments `compass`, Orientation `north`. Labels wrap to two lines and break anywhere in a very long word (pseudo-locale). Full names are the `title`. |
| Panel frame | Head (title in `gn-h` from the existing `expert.tab.*` key, one sentence of help from `panel.hint.*`), body (the only scrolling part, fields 16 px apart, groups with a rule and a `gn-over` title), footer (figures in `gn-mono` on the left, next section on the right). Instruments and Orientation are hosted content: they get the head but no footer. They must not draw a title of their own. The last "next" is Export (opens the dialog) on Layout. |
| Footer summaries | Place: latitude and longitude. Wall: declination and reclination. Outline: size. Gnomon: style angle, height or nodus height. Time: the time basis. Lines: number of enabled families. Layout: number of text frames. All formatted for the language, true minus. |
| Long explanations | Group-level definitions (declination, analemma) and the three long helps (gnomon kind, time basis) move under a closed native `<details>` "Learn more". Per-field helps stay under the field (one to two lines at 320 px, except the coordinates help which is a measured value plus text). |
| Sub-groups | `div role="group" aria-labelledby` with an `h3.gn-over`, a 1 px rule above. A `fieldset` was not used because a legend sits on the rule. |
| Drawing toolbar (60 px) | Left: view switch (`Segmented`, `aria-pressed`, testids `view-2d`, `view-3d`, `view-watch`). The former `tablist` semantics became a pressed-state group, as the kit and INSTRUCTIONS 7 ask. Right: an empty slot (`.gn-stage__slot`) filled by the dial with `<StageTools>` (see 3). |
| Time bar | Date button (a styled button over a transparent native date input, id `time-date`, label "Date"), civil time at 22 px `gn-mono` with the zone, day slider with a daylight band, Now / Day / Year, then the readouts row separated by vertical rules. True solar time in `--sun-ink`. The date button shows the short date; the long date and "following the clock" stay in a screen-reader paragraph (`time-date` testid). Playing buttons keep their full accessible names ("Play the day") and show the short words (Day, Year); while playing they show Pause. |
| Day band | `sunRiseTransitSet` of `@adlucem/astro` from local midnight of the date, place latitude and longitude, standard rise/set altitude. The band is `--sun` at 45 % opacity under the slider. Polar day fills the scale, polar night draws nothing (an `sr-only` sentence says which). Two bands when the sun is up across midnight. Zone time scale: the scale is the zone's clock day, no daylight-saving correction on a 23 h or 25 h day. |
| Readouts | Values keep the former test ids. The equation of time uses the true minus sign and "min" and "s". Altitude, azimuth, declination use the true minus. Readouts fold into a disclosure ("Show readouts") below 720 px. |
| Documents dialog | Sections (each with a `gn-over` heading): This dial (rename field bound to the title, Save as file, Open a file, Keep in this browser), Kept in this browser (list or empty state), Share by link, New dial from a preset, Examples (cards). The list is new: copies kept in `localStorage` under `adlucem.library.v1` (one entry, serialised documents, never uploaded). Per row: Open, Rename (inline field), Duplicate, Delete (inline confirmation in the row, danger button). Empty state: icon, "No dial kept yet", one sentence. A refused write (quota, private mode) shows an error callout and keeps the list as it was. No primary button in the dialog. The autosave of the current dial is untouched. |
| About dialog | Brand, the privacy sentence as an info callout (it used to be the page footer), Your data, libraries table (versions in `gn-mono`), how it was made, what to expect. Section headings are `gn-over`. |
| Export dialog | Info callout with the scale sentence and the sheet plan, group Paper (select, custom size, overlap), the four formats in a row (PDF primary), group Gnomon and installation, a result callout (ok or error, plus the existing live region), About link. Exports keep their own colours: nothing in the export code was touched. |
| Notice bar | Unchanged component, sits under the top bar. |
| Page footer | Removed (the window does not scroll). Its sentence is in About and data. The `contentinfo` landmark is gone, see the tests below. |
| Titlebar | `--titlebar-inset-left` and `--titlebar-inset-right` pad the top bar; the bar is `-webkit-app-region: drag`, buttons, selects, menus, groups are `no-drag`. Values are 0 on the web. No native wrapper exists in the repository. |
| Drawer (below 1100 px) | The panel is hidden and slides in over the drawing when a rail button is pressed. Close button in the panel head, Escape, or a click on the scrim. At 1100 px and above the panel is always shown. |
| Phone (below 720 px) | Rail at the bottom (horizontal, scrolls), top bar = logo, document button, "Menu" (all other actions as menu items: mode, undo, redo, theme, language, share, export), time bar = date, time, slider, readouts in a disclosure, Day/Year/Now buttons hidden, panel drawer above the bottom rail. Touch targets 44 px through `--h-control` on a coarse pointer. |
| Guided mode | `App` renders `GuidedFlow` alone in the area under the top bar (`main.gn-guided-host`, scrolls). The guided agent draws its own three columns and preview. The shell no longer renders the dial or the time bar in Guided. |

### 2. Test changes (selectors only, assertions kept)

- Tabs became rail buttons: `getByRole('tab', {name})` became `getByTestId('rail-<id>')` (`aria-selected` became `aria-current="true"`). View tabs became `view-2d`, `view-3d`, `view-watch`. The Export tab became the `open-export` button.
- `open-documents` and `open-about` are menu items: every use opens `document-menu` first. The test that checked focus back on `open-about` checks `document-menu` (the opener).
- Loops over `getByRole('tab')` iterate `.gn-railitem`.
- Landmarks: `contentinfo` no longer exists (footer removed). The test checks banner and main in Guided, and banner, main, complementary and navigation (the rail) in Expert.
- `feature-time.spec.ts` switches to Expert first: the time bar belongs to the Expert frame; Guided has its own preview slider (kit 5.6).
- RTL layout test switches to Expert first (the panel/drawing geometry it measures is the Expert one).
- `e2e/language-check.ts`: seven cognate or symbol entries for the new French keys (Menu, Instruments, Orientation, Style, point, point, Ø).
- New: `panels/shell.test.tsx` (day band, rail, panel footer, top bar, theme menu, export dialog state, kept documents). `e2e/shell.config.ts`: private copy of `core.config.ts` (own port 4396, own output folder, `--bypass-lock`).

### 3. Contract for other areas

- Dial: wrap the line navigation and zoom groups in `<StageTools>` (from `state/hooks.tsx`); they appear on the right of the 60 px toolbar. Without a host (a test rendering `Dial2D` alone) they render in place. The layer pills ("below the sheet, doubling as the legend") are drawn by `Dial2D`, which this agent does not own. `.gn-stage__view` is the scroll container that holds the dial, 3D and watch views.
- Guided: open the Export dialog with `useExportDialog().setOpen(true)` (or `setExportDialogOpen(store, true)`). The top bar already switches Export between primary and secondary using `ui.step` (last step = 6).
- Instruments and solver: hosted in `.gn-panel__body` (panel) and `.gn-stage__view` (stage); do not draw the section title in the panel (the shell does).
- `OrientationPanel.tsx` (the Wall section) is hosted unchanged: it still uses the legacy classes and has literal colours in its top view. No agent was assigned this file in the shell brief: it needs a pass.

### 4. Not done, or left for the integrator

- The layer pills and the dial sheet size (480 px at 1440 x 900) belong to the dial agent. At 1440 x 900 the available area is 1028 x 690 px, enough for a 540 px sheet plus 50 px of layers.
- `components/ThemeSwitch.tsx` and `components/Tabs.tsx` are no longer used (kept, not deleted).
- The documents list is a small new feature (kept copies). If it is not wanted, hide the section and the "Keep in this browser" button: nothing else depends on it.

---

<!-- source (archived in archive/design-addenda-2026-12-13/): ADDENDUM-guided.md -->

## AdLucem design system: guided addendum

Date: 2026-12-13. Scope: INSTRUCTIONS step 6 (section 5.6), the orientation panel and the notice messages. Files: `apps/web/src/panels/{GuidedFlow,OrientationPanel,Notice}.tsx`, `apps/web/src/styles/guided.css`, `apps/web/src/i18n/{en,fr}.guided.ts`, `apps/web/src/panels/GuidedFlow.test.tsx`.

### 1. What the kit shows and what was built

Three columns: steps 220 px on `--bg`, form 400 px on `--surface`, preview on `--canvas`. Steps: done (check, `--ink-2`), current (`aria-current="step"`, filled dot), upcoming (`--ink-3`), all clickable, all seven kept. Form: "Step n of 7", the question in `gn-title`, the hint, the fields, then Back (secondary, left) and Continue (primary, right, with the next step name and a chevron). Preview: the existing Dial / 3D / Dial and watch views (`ViewTabs`), then a card with the sentence, the day slider and the link "Why this gap?".

The guided root sets `document.documentElement.dataset.mode = "guided"` and `dataset.guidedLast = "true"|"false"` (true on step 7). Both are removed on unmount. The shell reads `guidedLast` to make Export primary only on the last step.

### 2. Decisions where the kit is silent

| Gap | Decision |
|---|---|
| Question per step | New keys `guided.q.*` (the kit only shows step 2). The existing `guided.intro.*` texts are the hint under the question and are unchanged. The heading `data-testid="step-title"` holds "Step n of 7" (over-title) and the question; the old "Step n of 7: step name" text is gone, the step name stays in the steps column. |
| Button label | Kept `guided.next` ("Next: name") rather than "Continue: name" (texts are kept). It is the primary button, in the Continue position. |
| Last step footer | Back plus "Open the expert panel" as a secondary button. The one primary button of the window is Export in the top bar (`guidedLast`). `ExportsPanel primary` is owned by the export agent; it should not draw a second primary button in guided mode. |
| Welcome text (step 1) | An info `gn-callout` with the title, the text and a compact secondary button "Skip to the last step". |
| Wall step | The seven presets stay real radio inputs (the e2e suites call `.check()`). The input is transparent and covers a `gn-choice` label laid out as a row: 22 px icon, title, hint. The checked card takes the active-card rule of the kit (1 px ink border plus inner ring). Focus ring on the label through `input:focus-visible + label`. A grid would not fit 7 cards with a hint in 400 px. |
| Lines step | The nine controls are grouped in four blocks separated by a rule, no sub-title. |
| Preview step | The three summary sentences sit in a flat bordered list; measured values (coordinates, zone, bearing, tilt, times) are in `gn-mono`; the solar reading is in `--sun-ink` (it is the solar time). Wording unchanged. |
| Gap card sentence | "At {watch} on your watch, the dial reads {dial}." (present tense: the card follows the slider, so the sentence is about the chosen moment). If the Sun does not light the plane: "...the sun does not shine on the dial." The dial time is `--sun-ink`, both times `gn-mono`. |
| Day slider | `gn-range--time` over a track and a `--sun` band at 45 % from the engine's rise and set (`sunRiseTransitSet`, from local midnight of the shown day; polar day fills the track, polar night draws no band, a set before a rise draws two spans). Same scrub action as the time bar. |
| "Why this gap?" | Sets `view = 'watch'` (Dial and watch). While that view is open the button reads "Back to the dial" and sets `view = '2d'`. |
| Narrow windows | Below 1100 px the steps become a horizontal, scrollable stepper on top (current step centred), form 360-400 px plus preview below it in a second column. Below 720 px one column: stepper, form, preview. Coarse pointer: step buttons 44 px. |
| Date line | Long date and time zone in a `gn-hint` under the slider. |

### 3. Orientation panel (wall plane)

The panel is the plane tab of Expert and the angle block of the Wall step (declining presets). The "finder" (shadow measurement) is the solver stage of the instruments agent; this panel only links to it.

- **Method cards** (two `gn-choice`, `aria-pressed`): "Compass bearing" and "Declination". They choose which pair of fields comes first and which instruction is shown. Both pairs stay on screen and editable (the second one under "Same wall, other convention") because the document stores one bearing and one tilt and the e2e specs edit either.
- **Instruction**: one `gn-hint` line, `role="status"`, text per method, new keys.
- **Result card** (`gn-card`): the compass, a "Result" over-title, three readouts in `gn-mono` (bearing, declination, tilt, French decimal comma), a plain sentence ("The wall faces south-west." with eight wind names, localised), and the hemisphere rule as hint.
- **Compass** (`TopView`): drawn with classes on tokens only: ring on `--well`, axes `--line-strong`, eight ticks, N in bold `--ink`, the wall plate in `--ink`, the normal in `--ink-2`, the equator-facing reference dashed `--ink-3`. No sun orange and no sky blue: it is not a shadow, a date or an information message.
- **Empty state**: the panel always has a value. Tilt 0 shows "Tilt 0: the plane lies flat and faces up." in place of the facing sentence.
- **Error state**: field errors use the foundation `gn-error` under the field with `aria-invalid` (kernel messages stay friendly through `friendlyKernelMessage`). No second error surface.
- **Finder link**: "Find my wall orientation" as a secondary button with the locate icon and a line "No compass? Measure the shadow of a stick instead." It sets `mode = expert`, `expertTab = solver` (also from Guided).

### 4. Notice

`NoticeBar` renders a `gn-callout`: info (sky soft, info icon), warning (`--well` plate, 1 px `--line-strong` ring, triangle icon, no new hue) and error (`--surface`, 1 px `--danger` ring, triangle icon, `role="alert"`). Colour never carries the meaning alone: icon plus text. The dismiss action is a compact ghost button. The store's `Notice.kind` is still `'info' | 'error'`; the component already accepts `'warning'`. `data-testid="notice"` and the roles are kept.

### 5. Checks

`pnpm exec vitest run apps/web/src/panels/GuidedFlow.test.tsx` (8 tests). Screenshots in a built preview at 1440 x 900 (light and dark, English and French), 1000 x 800 and 600 x 900: no external request, no page error.

### 6. Legacy rules now unused (in `app.css`, not touched: not in this agent's list)

`.stepper`, `.stepper .n`, `.step-title`, `.step-intro`, `.step-nav`, `.welcome`, `.welcome-title`, `.summary`, `.radio*`, `.orient-top`, `.topview`, `.notice*`, `.scale-statement`. `.step-intro`, `.step-title` and `.step-nav` are still present as extra class names on the new markup (a unit test and the French e2e spec read `.step-intro`); guided.css overrides what they set.

---

<!-- source (archived in archive/design-addenda-2026-12-13/): ADDENDUM-dial.md -->

## AdLucem design addendum: dial, 3D, watch, instruments, solver

Decisions for screens the kit does not draw, taken by the dial agent on 2026-12-13. Kit tokens, components and rules only: no new colour, texture or gradient. Sun orange only for shadow, now and solar time; sky blue only for date curves, information and focus. Panel buttons are secondary or ghost, since Export in the top bar is the one primary.

### 1. Dial view (`view2d/Dial2D.tsx`, `styles/dial.css`)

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

### 2. 3D view (`modules/view3d`)

- Palette read from computed tokens (`readPalette`): background `--canvas`, plate `--paper`, outline `--d-cut`, line tones ink, accent and muted to `--d-hour`, `--d-decl`, `--d-mark`, gnomon `--ink-2`, nodus `--d-shadow`, ray and sun `--sun`. The direct light is white mixed 12 % toward `--sun`.
- three.js `Color` takes linear values: tokens go through `setRGB(r, g, b, SRGBColorSpace)`.
- Theme change: a `MutationObserver` on `data-theme` of the root calls `Engine.refreshTheme()` (palette re-read, background reset, scene rebuilt). Checked live: canvas corner pixel changes from 238,239,241 to 8,9,11 without reload.
- Tools (zoom out, zoom in, Reset view) form a `gn-group`; the fallback is a `gn-callout` with a secondary restart button. New key `view3d.tools` (module catalogue).

### 3. Dial and watch gap (`modules/watch`)

- Kit component: total in 28 px mono, 10 px bar with proportional segments, one row per contribution with a signed value. Longitude `--sun`, equation of time `--sky`.
- Two contributions are not in the kit: daylight saving uses `--ink-2`, zone rounding `--ink-3` (neutrals).
- The bar keeps the signed layout of the former stacked bar: contributions that make the watch read earlier sit left of a centre tick, later ones right. Numbers are the existing computed values. Minus signs are U+2212.
- New key `watch.total.label` (module catalogue).

### 4. Instruments panel and stage

- Kind selection: four `ChoiceCard`s in a `gn-choice-grid` (icons floor, gnomon, lines, clock; short names `dial.inst.short.*`), a one-line description (`dial.inst.what.*`) and a "Learn more" disclosure for the long text. The `instrument-select` select became cards; e2e now clicks `instrument-<kind>`.
- Place block: a chip with the place name, coordinates in mono with degree sign and hemisphere (`fmtCoord`), and a hint that the place is taken from the current dial.
- Parameters: kit `Field` with unit inside the field, hints through `describedBy`. First and last hour share a row. Reset is a ghost small button.
- Errors in `Callout` (error), unrolled note in `Callout` (info). Stakeout tables are focusable scroll regions; CSV export is a secondary small button.
- Stage: title and hint, then the true-size dial in `source` mode. Empty and error states use `gn-empty` (error hint `dial.stage.errorHint`).

### 5. Solver panel and stage

- Order: intro hint, diagram (`sd-*` classes on tokens: axes `--ink`, guides `--ink-3`, tip `--sun`), "What to measure" disclosure, stick and time zone, marks, actions, results.
- Marks: one `gn-card` per mark with date and time (mono), x and y fields in mm, remove icon button when more than two marks. Add mark is ghost small; Find the orientation is secondary.
- Results: key/value rows in mono with units, warnings in a `Callout`, alternatives, residuals table. Applying is a secondary button; success is an ok `Callout`.
- Stage: empty state "No result yet" (`dial.solver.emptyTitle`) before a run, then the sheet in the plane of the surface.

### 6. Export identity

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
