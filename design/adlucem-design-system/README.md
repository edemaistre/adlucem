# AdLucem design system (final, 2026-12-13)

The kit delivered as version 0.1 (`../adlucem-design-system-0.1-source/`, untouched, still named Gnomon) plus what the application added. This folder is the working copy to read.

## Source of truth

| Question | File | Note |
|---|---|---|
| Rules, tokens, components, usage | `DESIGN_SYSTEM.md`, `INSTRUCTIONS.md` | From the kit. Where a document and a mockup differ, the document wins. |
| What the kit did not cover and how it was designed; kit bugs fixed | `ADDENDUM-adlucem-extensions.md` | Wins over the kit wherever it states a decision or a fix. |
| Token values the application uses | `tokens.css` | Copy of `apps/web/src/styles/tokens.css`. The application file is the live one; this copy is a snapshot of 2026-12-13. Wins over `tokens/tokens.json` and `css/gnomon.css`. |
| Component styles the application uses | `components.css` | Copy of `apps/web/src/styles/components.css` (kit `gnomon.css` with the fixes of the addendum). Snapshot. |
| Icons, logo | `icons/*.svg` | From the kit, unchanged. |
| Static look targets | `reference/*.html` | From the kit. They use `css/gnomon.css`, which still has the kit bugs listed in the addendum. |
| Original kit text | `KIT-README.md`, `css/gnomon.css`, `tokens/tokens.json` | Historical. Not the source of truth where the addendum or `tokens.css` differ. |

The user-visible product name is AdLucem. The class prefix `gn-` and the kit file names keep the former name Gnomon on purpose.
