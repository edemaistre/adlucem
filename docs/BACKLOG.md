# Backlog (owner requests), in order

## Status 2026-12-14
Done since 2026-12-13: 3D clay view with text, Sun and rays; ground stays horizontal for tilted plates; equatorial style crosses the plate and shows marks on both faces; dial menu (this dial, My dials, new, files, delete) and settings menu top right; first-run introduction with Guided or Expert routing; discreet (?) help beside settings; dial type changeable in Expert and Guided; hide hour lines outside solstices; AI-drawn dial type icons; desktop builds (docs/RELEASE.md).

Open items from the final UX audit (evidence in the audit screenshots, not fixed yet):
- Phone: Expert panels are full-screen sheets that hide the dial while editing; Guided shows the dial below the form from step 1 to 4; the tab bar scrolls sideways with no cue; sliders and the 3D tab are under 44 px.
- Guided step 2: the Back/Next footer is below the fold at 1440x900 and the last type card is cut.
- 3D on a phone: polar and equatorial dials run past the frame; default camera on a vertical dial is steep; an orange glow shows at night.
- Dial menu has no arrow-key navigation (Tab only); toasts cover the readout area.
- "Use my location" touches the latitude and longitude fields; the time zone list is a plain 300-entry list box.
- In French the watch view shows the date as 2026-12-14.
- The default title is regenerated when the type changes only while it still starts with the old type name.
- Desktop: Windows and Linux builds were not launched (no machine); macOS app not notarised; Windows exe carries the stock Electron icon.

## Older notes (2026-12-13)
Status as of the last commit f9699ad. Owner = the user. Each item needs a test or a screenshot before it is called done.

## In progress (workflow wf_b502f75e-bbf)
- 3D view: caption layout bug, the 2D text (numerals, letters) shown in 3D, clay-like render, redesigned Sun with the orientation of the sun rays.
- Verification of the previous batch: document menu (all dials listed), New dial, Save, Delete, Erase all data, Guided with the full time bar and a full-size dial, time slider thumb alignment, style length and thickness sliders, "style tip at the nodus" option, Dial and watch layout, the "3D view could not start" error.

## Next (after the 3D workflow ends, same files)
0. 3D toolbar: a full screen button (Fullscreen API on the 3D stage, Escape exits, also for the 2D dial) and a better reset: animated return plus preset views (front, top, side, perspective) instead of the single "Reset view" button.
0b. Interface colour pass: sky blue as the accent (primary button, active tab and step, selection, sliders, focus), soft tints for callouts and headers, green/red for ok/destructive, layered backgrounds; keep orange for sun and shadow only; light and dark; contrast 4.5:1; before/after screenshots.
0c. Icons for dial types are done in the New dial dialog and Guided "Wall or plane" step (components/DialTypeArt.tsx); extend them to the gallery and the future visual start.
0d. Option to hide hour lines outside the solstice lines: in progress (workflow wf_b5d16b3a-3a3).

0e. Dial manager (menu + dialog). Menu with sections: "This dial" (Rename, Duplicate, Save in this browser, Export, Download .adlucem.json, Copy share link, Delete this dial), "My dials" (5 latest kept, click opens, "All my dials..."), then New dial, Open a file, and a separated danger zone (About and data, Erase all data). Dialog "My dials": a card per kept dial with a thumbnail of the drawing, name, place, type, date, actions Open, Rename, Duplicate, Export, Delete (confirmed). Menu items need headings and separators (Menu.tsx). Renaming: current dial renamable from the menu (done: Rename dialog) and from the manager.

## Next
1. Explanatory diagrams ("how the dial is built and how it sits on its surface"): more graphs, 3D views and diagrams. Candidates: side elevation of the style (angle to the plane, nodus height, style length), plan view of the plate on the wall (declination, inclination, compass), exploded 3D (plate, style, nodus, wall), hour-angle construction, shadow geometry through the day, gnomon/style cross-section with dimensions, a reading guide for the sheet. Use the design system tokens; oracle tests for every computed number.
2. "Depart visuel" (Lot 1): gallery of visual tiles at opening, 3-page wizard (place with searchable list, dial type with image cards, orientation) with live preview. Illustrations drawn by us, nothing copied from the market product the owner photographed (Shadows Pro screens: place list with zone, type cards with illustrated rows).
3. New functions (Lot 2): Ephemerides panel, solar diagram, printable protractor, missing line types (Italian, Babylonian, temporal hours; azimuth and altitude lines; diurnal arcs; meridian curve), sub-style line, epure, XY axes.
4. The `.deb` package for Debian (deferred until the design settles).
5. Open question to ask the owner: "pointe du gnomon coincide avec les lignes de solstice" was implemented as "style tip at the nodus" (caster.lengthMm = nodusAlongStyleMm). Confirm that is the intended meaning.
6. Known small items: FR time-bar wrap at 1280x720, literal colours left in compass and solver SVGs, unused ThemeSwitch.tsx and Tabs.tsx, dead CSS `.notice.error`.
7. Junk cleanup reminder (list sizes, ask, delete only on an explicit yes): apps/web/dist-offline-e2e, docs/gates/archive-gate3-artifacts-20261213-0121, archive/pre-adlucem-test-artifacts-2026-12-13 (10 MB), old gnomon-exp-*, gnomon-offline-*, gate3-canary-* folders in the OS temp folder.
