# AdLucem design system: guided addendum

Date: 2026-12-13. Scope: INSTRUCTIONS step 6 (section 5.6), the orientation panel and the notice messages. Files: `apps/web/src/panels/{GuidedFlow,OrientationPanel,Notice}.tsx`, `apps/web/src/styles/guided.css`, `apps/web/src/i18n/{en,fr}.guided.ts`, `apps/web/src/panels/GuidedFlow.test.tsx`.

## 1. What the kit shows and what was built

Three columns: steps 220 px on `--bg`, form 400 px on `--surface`, preview on `--canvas`. Steps: done (check, `--ink-2`), current (`aria-current="step"`, filled dot), upcoming (`--ink-3`), all clickable, all seven kept. Form: "Step n of 7", the question in `gn-title`, the hint, the fields, then Back (secondary, left) and Continue (primary, right, with the next step name and a chevron). Preview: the existing Dial / 3D / Dial and watch views (`ViewTabs`), then a card with the sentence, the day slider and the link "Why this gap?".

The guided root sets `document.documentElement.dataset.mode = "guided"` and `dataset.guidedLast = "true"|"false"` (true on step 7). Both are removed on unmount. The shell reads `guidedLast` to make Export primary only on the last step.

## 2. Decisions where the kit is silent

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

## 3. Orientation panel (wall plane)

The panel is the plane tab of Expert and the angle block of the Wall step (declining presets). The "finder" (shadow measurement) is the solver stage of the instruments agent; this panel only links to it.

- **Method cards** (two `gn-choice`, `aria-pressed`): "Compass bearing" and "Declination". They choose which pair of fields comes first and which instruction is shown. Both pairs stay on screen and editable (the second one under "Same wall, other convention") because the document stores one bearing and one tilt and the e2e specs edit either.
- **Instruction**: one `gn-hint` line, `role="status"`, text per method, new keys.
- **Result card** (`gn-card`): the compass, a "Result" over-title, three readouts in `gn-mono` (bearing, declination, tilt, French decimal comma), a plain sentence ("The wall faces south-west." with eight wind names, localised), and the hemisphere rule as hint.
- **Compass** (`TopView`): drawn with classes on tokens only: ring on `--well`, axes `--line-strong`, eight ticks, N in bold `--ink`, the wall plate in `--ink`, the normal in `--ink-2`, the equator-facing reference dashed `--ink-3`. No sun orange and no sky blue: it is not a shadow, a date or an information message.
- **Empty state**: the panel always has a value. Tilt 0 shows "Tilt 0: the plane lies flat and faces up." in place of the facing sentence.
- **Error state**: field errors use the foundation `gn-error` under the field with `aria-invalid` (kernel messages stay friendly through `friendlyKernelMessage`). No second error surface.
- **Finder link**: "Find my wall orientation" as a secondary button with the locate icon and a line "No compass? Measure the shadow of a stick instead." It sets `mode = expert`, `expertTab = solver` (also from Guided).

## 4. Notice

`NoticeBar` renders a `gn-callout`: info (sky soft, info icon), warning (`--well` plate, 1 px `--line-strong` ring, triangle icon, no new hue) and error (`--surface`, 1 px `--danger` ring, triangle icon, `role="alert"`). Colour never carries the meaning alone: icon plus text. The dismiss action is a compact ghost button. The store's `Notice.kind` is still `'info' | 'error'`; the component already accepts `'warning'`. `data-testid="notice"` and the roles are kept.

## 5. Checks

`pnpm exec vitest run apps/web/src/panels/GuidedFlow.test.tsx` (8 tests). Screenshots in a built preview at 1440 x 900 (light and dark, English and French), 1000 x 800 and 600 x 900: no external request, no page error.

## 6. Legacy rules now unused (in `app.css`, not touched: not in this agent's list)

`.stepper`, `.stepper .n`, `.step-title`, `.step-intro`, `.step-nav`, `.welcome`, `.welcome-title`, `.summary`, `.radio*`, `.orient-top`, `.topview`, `.notice*`, `.scale-statement`. `.step-intro`, `.step-title` and `.step-nav` are still present as extra class names on the new markup (a unit test and the French e2e spec read `.step-intro`); guided.css overrides what they set.
