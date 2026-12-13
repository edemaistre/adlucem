# Themes (looks): review gate

Date: 2026-12-13. Three themes plus the default, all light, all CSS only (apps/web/src/styles/theme-*.css). No network request, no web font, no dark mode. Exports are not touched by a theme.

## How to switch

- Query parameter: `?theme=drafting`, `?theme=stone`, `?theme=studio` (default is `?theme=default` or no parameter). The parameter wins over the stored choice.
- The "Look" select in the header (data-testid `theme`); the choice is stored in localStorage key `gnomon.theme`.
- Code: apps/web/src/theme.ts sets `data-theme` on `<html>`.

## Themes

| Theme | Palette | Fonts (system stacks only) | Lowest contrast measured by its author |
|---|---|---|---|
| Drafting | paper #f7f9fc, navy #0f3b82, graphite #1c2430; dial: cut #0a1426, hours and text #1a44a3, engraving #067a9e, declination #b3261e, analemma #00695c, shadow #6d28d9 | ui-sans-serif / system-ui for text, ui-monospace for values and readouts; uppercase tracked headings | 4.38:1 (construction pencil on the plate), text 5.3, borders 4.84, focus 10.12 |
| Stone | plaster #f4ecda, umber #2c1d12, brass #bf9a46, terracotta #9a4120, verdigris #1b6556; dial: ink #2a1a0f, declination #b04a1f, analemma #0f6a58, cut #6b1d12, shadow #284d85 | Iowan Old Style / Palatino / Georgia for titles, system-ui for body | 3.76:1 (declination on the sandstone table, 3:1 needed), text 7.36, borders 3.8, focus 5.89 |
| Studio | indigo #3f37c9, amber #b45309, cream #fdf8ec, ink #16152b; dial: cut and hours #17162b, engraving #2e2791, declination #b45309, analemma #4f46e5, furniture #0f766e, shadow #0369a1 | system-ui, rounded pill controls, heavy headings | text 6.50, UI borders 3.63, dial layers 4.93 (874 checks, none failing) |

Contrast figures are the ones each theme author measured in Chromium. I did not re-measure them; I ran axe (wcag2a, wcag2aa), which found no violation (below).

## What I checked (review round)

- Captures: 4 looks x (guided start, Preview with the "declining wall, analemmas, Lyon" example from the Documents gallery, Expert Lines, More instruments) at 1440x900, plus the start screen at 390x844 and a keyboard focus crop. 3 capture rounds.
- axe-core wcag2a + wcag2aa: 4 looks x 2 viewports (1440, 390) x 2 languages (EN, FR) x 5 states (start, preview, expert Lines, More instruments, Documents dialog) = 80 scans, 0 violations.
- pnpm lint, pnpm typecheck, vitest: green (83 files, 1054 tests), run after the CSS fix.
- Playwright feature specs on chromium, default look (apps/web/e2e/feature-*.spec.ts): 72 passed. The stock core.config.ts could not start its own server because the owner's preview on 4173 holds Vite's command lock, so I ran the same specs against `vite preview --bypass-lock` on a free port with a temporary copy of the config. A first run against a plain static server failed the LCP budget (3.9 s, no compression); on vite preview it is 1.6 s.
- Firefox and WebKit smoke with `?theme=stone`: loads, `data-theme` is stone, no console error, screenshots saved.
- Exports: SVG and DXF of the same document downloaded under each of the four looks: byte-identical (SVG sha256 prefix 626ec78615ed7ca7, 29733 bytes; DXF ad4ede9e419ef2c4, 81628 bytes). PDF was not compared.

## Defect found and fixed

More instruments preview: in all three themes the plate fill (opaque on the cut polygon) was painted after the instrument's hour lines, so the preview showed an empty plate (Stone, Studio) or very faint lines (Drafting). Fixed in each theme file with `mix-blend-mode: multiply` on `polygon.dial-layer-cut` and `isolation: isolate` on `.canvas svg`. Example of the defect: final-round3/round1-studio-instruments-blank-example.png.

## Sheets

All in docs/screenshots/themes/final-round3/:
- contact-sheet-default.png, contact-sheet-drafting.png, contact-sheet-stone.png, contact-sheet-studio.png (one per look: start, preview, lines, instruments, phone, focus)
- compare-1-start.png, compare-2-preview.png, compare-3-lines.png, compare-4-instruments.png (four looks in a 2x2 grid, order: default, drafting, stone, studio), compare-5-phone.png (4 phones in a row), compare-6-focus.png, compare-dial-zoom.png
- smoke-stone-firefox-webkit.png
Earlier per-theme author screenshots remain in docs/screenshots/themes/.

## Remaining defects and limits

- Not themed (outside the theme files): the compass SVG, WatchPanel inline styles, the 3D view, the solver diagram. They keep their original colours on a backing panel; I did not review them under each look.
- Stone: declination on the sandstone table is 3.76:1, above the 3:1 requirement but the lowest dial value of the three themes. Drafting construction layer is 4.19 to 4.38:1.
- Phone view (390x844) of Drafting wraps the header on three rows; it is readable and not clipped.
- Analemma and construction layers were not drawn in some authors' measurement states; in my captures the analemma appears in the Preview example.
- Contrast numbers were not re-measured by me; spot checks were by eye on the zoomed dial crop and focus crops (focus ring clearly visible in all four looks).
- Not run: the journey and offline specs, firefox/webkit full specs.
