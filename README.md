# AdLucem

**Design a sundial for your place and print it at true size.** Enter where it will stand and what it is fixed to (the ground, a wall, a tilted plane). AdLucem computes the hour lines and date curves, shows the shadow moving over the day and the year, and exports a drawing at 1:1 scale: a PDF tiled on ordinary paper, SVG, DXF or CSV. English, French, Spanish, German and Italian. Free and open source (MIT).

![Guided mode: a horizontal dial computed for Lyon, with the time bar under the drawing](docs/images/guided-place.png)

## Video tutorial (2 min 38)

[![Watch the tutorial: AdLucem from the first step to a printed sheet](docs/images/tutorial.jpg)](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-tutorial.mp4)

A narrated walk through the app: place, wall or plane, size and lines, gnomon, the time bar, the 3D view, Expert mode, export and the dial menu. [Watch it](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-tutorial.mp4) or get the [version without on-screen text](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-tutorial-clean.mp4).

## Use it

| You want | Go to |
|---|---|
| **Try it now, nothing to install** | **[edemaistre.github.io/adlucem](https://edemaistre.github.io/adlucem/)** (any recent browser, phone included) |
| **An app on your computer** | [Latest release](https://github.com/edemaistre/adlucem/releases/latest), or the direct links below |
| **Learn how to use it** | [User guide](docs/GUIDE.md) |
| **Build or modify it** | [Install and run](#install-and-run) |

### Web or desktop app: which one?

The web version and the desktop apps are the same application. The desktop apps are the web version packaged with Electron, so they open in their own window and need no browser.

| | Web | macOS / Windows / Linux apps |
|---|---|---|
| Install | none | download once |
| Works offline | yes, after the first visit (it installs itself as an offline app in the browser) | yes |
| Network requests | only to load the page | none |
| Your dials are saved | in that browser, on that computer | in the app, on that computer |
| Updates | automatic, on the next visit | download the next release |

No account, no upload, no tracking in either. To move a dial to another computer or browser, use **Export** in the dial menu, or **Share**, which copies a link that contains the whole dial.

### Download the apps (v0.1.1)

| System | File | How to install |
|---|---|---|
| macOS (Apple silicon and Intel) | [AdLucem-0.1.1-mac-universal.dmg](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-0.1.1-mac-universal.dmg) ([zip](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-0.1.1-mac-universal.zip)) | Open the dmg, drag AdLucem to Applications. First launch: right-click the app, Open, then confirm. |
| Windows 10 and 11, 64-bit | [AdLucem-Setup-0.1.1-win-x64.exe](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-Setup-0.1.1-win-x64.exe) ([portable zip](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-0.1.1-win-x64.zip)) | Run the installer. If SmartScreen warns: More info, Run anyway. |
| Linux, Debian or Ubuntu, 64-bit | [AdLucem-0.1.1-linux-amd64.deb](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/AdLucem-0.1.1-linux-amd64.deb) | `sudo apt install ./AdLucem-0.1.1-linux-amd64.deb` |

Checksums: [SHA256SUMS.txt](https://github.com/edemaistre/adlucem/releases/download/v0.1.1/SHA256SUMS.txt). The apps are not code-signed, which is why macOS and Windows show a warning the first time. Only the macOS app has been launched and checked by the author; the Windows and Linux builds have been checked for file structure but not run on those systems, so reports are welcome ([issues](https://github.com/edemaistre/adlucem/issues)). Build steps: [apps/desktop/README.md](apps/desktop/README.md) and [docs/RELEASE.md](docs/RELEASE.md).

## What it does

Two ways to work, switchable at any time from the top bar. Everything you set in one mode is visible in the other, and you can change anything later, including the type of dial.

**Guided**: seven steps in plain words (place, wall or plane, size and shape, lines, gnomon, preview, export), with the dial and the time bar always visible. A small (?) next to a setting explains it.

![Guided step 2: choose the kind of surface among seven dial types](docs/images/guided-type.png)

**Expert**: every setting in sections (Place, Wall, Outline, Gnomon, Time, Lines, Layout, Instruments, Orientation).

![Expert mode, Lines section](docs/images/expert.png)

**See it in 3D**: the plate, the gnomon, the Sun and its rays, with the shadow at the chosen date and time.

![3D view of the dial with the Sun and the shadow](docs/images/view-3d.png)

**Export at true scale**: PDF tiled over sheets of paper (A4, Letter and others) with alignment marks, SVG and DXF for cutting or engraving, CSV of the coordinates, a gnomon cutting template, and an assembly and installation sheet.

![Export dialog](docs/images/export.png)

Dial types: horizontal, vertical (direct or declining), inclined declining, polar, equatorial and meridian. Extra instruments: analemmatic, shepherd, bifilar, equatorial ring, and a solver. Light and dark themes, and a layout for phones.

| First launch | Dial menu | Dark theme |
|---|---|---|
| ![Introduction](docs/images/intro-1.png) | ![Dial menu](docs/images/dial-menu.png) | ![Dark theme](docs/images/guided-dark.png) |

## How reliable is it?

The Sun's position is checked against JPL Horizons and the plane geometry against independent formulas (reports in `docs/gates/`). The automated suite has 99 test files and 1289 tests. Nothing has been printed, assembled and compared with the real Sun yet: check a first print against a known time before cutting anything expensive. `docs/MORNING_REVIEW.md` lists what still needs a human.

## Install and run

Web version from source (Node 22 and pnpm 10):

```
pnpm install
pnpm dev                    # http://127.0.0.1:5173
pnpm build && pnpm serve    # production build on http://127.0.0.1:4173
```

## Test

```
pnpm check      # typecheck, lint, unit tests
pnpm exec vitest run
pnpm e2e        # Playwright journeys against a production build
```

## Licence

MIT, see `LICENSE`. Third-party material (fonts, astronomical data, illustrations) is listed in `THIRD_PARTY_NOTICES.md` and `docs/licences-data.md`. The redistribution terms of two openly published data tables (VSOP87 and IERS EOP C04) are not stated in the source files; if you hold rights in them and want a change, open an issue.

## For contributors

Read `docs/conventions.md` first (frames and signs are where dials go wrong), then `docs/STATE.md`, `docs/DECISIONS.md` and `docs/MASTER_PLAN.md`. Kernel packages (astro, gnomonics, document, drawing) are pure TypeScript with no clock, randomness or host APIs. A test is never weakened and a threshold never changed to make a result pass; reference values come from fetched sources with provenance.

## Layout

- `packages/astro`: time scales and the Sun. `packages/gnomonics`: plane-dial kernel. `packages/document`: Dial Document schema, presets, undo, share link. `packages/drawing`: Drawing IR (millimetres, y up). `packages/exporters`: SVG, DXF, CSV, tiled PDF.
- `apps/web`: the application (Vite and React). `tools/validation`: reference fixtures and oracle scripts.
- `docs/`: plan, state, decisions, ADRs, gate reports, conventions.

Current state (2026-12-14): Phases 1 to 3 plus five extra instruments (analemmatic, solver, shepherd, bifilar, equatorial ring) are built and self-certified, pending owner review. Full suite: 99 files, 1289 tests passing. Nothing has been printed, assembled or compared with the real Sun. Read `MORNING_REPORT.md` for evidence, gate verdicts, known limits and owner checks; `docs/STATE.md` for the handoff.

