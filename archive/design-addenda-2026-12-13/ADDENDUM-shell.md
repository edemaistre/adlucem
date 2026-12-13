# Addendum: shell (top bar, rail, panel, stage frame, time bar, dialogs)

Scope: INSTRUCTIONS steps 3, 4 (frame and time bar), 8, 9 and the Expert part of 5.x, with the table of section 6. Files: `App.tsx`, `panels/{TopBar,Menu,ExpertPanel,TimeBar,ViewTabs,DocumentsPanel,documentLibrary,ExportsPanel,AboutDialog,PlacePanel}`, `state/hooks.tsx` (additions), `styles/shell.css`, `i18n/{en,fr}.shell.ts`. The class prefix is `gn-`. New colours: none.

## 1. Where the kit is silent, and what was decided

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

## 2. Test changes (selectors only, assertions kept)

- Tabs became rail buttons: `getByRole('tab', {name})` became `getByTestId('rail-<id>')` (`aria-selected` became `aria-current="true"`). View tabs became `view-2d`, `view-3d`, `view-watch`. The Export tab became the `open-export` button.
- `open-documents` and `open-about` are menu items: every use opens `document-menu` first. The test that checked focus back on `open-about` checks `document-menu` (the opener).
- Loops over `getByRole('tab')` iterate `.gn-railitem`.
- Landmarks: `contentinfo` no longer exists (footer removed). The test checks banner and main in Guided, and banner, main, complementary and navigation (the rail) in Expert.
- `feature-time.spec.ts` switches to Expert first: the time bar belongs to the Expert frame; Guided has its own preview slider (kit 5.6).
- RTL layout test switches to Expert first (the panel/drawing geometry it measures is the Expert one).
- `e2e/language-check.ts`: seven cognate or symbol entries for the new French keys (Menu, Instruments, Orientation, Style, point, point, Ø).
- New: `panels/shell.test.tsx` (day band, rail, panel footer, top bar, theme menu, export dialog state, kept documents). `e2e/shell.config.ts`: private copy of `core.config.ts` (own port 4396, own output folder, `--bypass-lock`).

## 3. Contract for other areas

- Dial: wrap the line navigation and zoom groups in `<StageTools>` (from `state/hooks.tsx`); they appear on the right of the 60 px toolbar. Without a host (a test rendering `Dial2D` alone) they render in place. The layer pills ("below the sheet, doubling as the legend") are drawn by `Dial2D`, which this agent does not own. `.gn-stage__view` is the scroll container that holds the dial, 3D and watch views.
- Guided: open the Export dialog with `useExportDialog().setOpen(true)` (or `setExportDialogOpen(store, true)`). The top bar already switches Export between primary and secondary using `ui.step` (last step = 6).
- Instruments and solver: hosted in `.gn-panel__body` (panel) and `.gn-stage__view` (stage); do not draw the section title in the panel (the shell does).
- `OrientationPanel.tsx` (the Wall section) is hosted unchanged: it still uses the legacy classes and has literal colours in its top view. No agent was assigned this file in the shell brief: it needs a pass.

## 4. Not done, or left for the integrator

- The layer pills and the dial sheet size (480 px at 1440 x 900) belong to the dial agent. At 1440 x 900 the available area is 1028 x 690 px, enough for a 540 px sheet plus 50 px of layers.
- `components/ThemeSwitch.tsx` and `components/Tabs.tsx` are no longer used (kept, not deleted).
- The documents list is a small new feature (kept copies). If it is not wanted, hide the section and the "Keep in this browser" button: nothing else depends on it.
