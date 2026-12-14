# AdLucem desktop

Electron shell around the web build (apps/web/dist). Standalone npm project: not part of the pnpm workspace, own package-lock.json.

- Product name AdLucem, app id com.adlucem.app, version 0.1.0 (package.json), Electron 45.7.0, electron-builder 26.18.0.
- main.cjs: one window 1440x900 (min 900x600), hidden inset title bar on macOS (the shell injects --titlebar-inset-left: 78px), default frame on Windows and Linux (insets 0), minimal Edit, View and Window menu, external links open in the system browser, sandbox on, context isolation on, no Node in the page, only clipboard permissions granted.
- The web build is served from the custom scheme app://adlucem/ (standard, secure, fetch and service worker enabled), so localStorage keeps one origin across launches. Unknown paths without a file extension return index.html.
- The app makes no network request of its own: no updater, no telemetry, no crash reporter, no CDN fonts.

## Rebuild

Run from the repo root first: `pnpm -s build`. Then in this folder:

    npm install
    npm run icons                       # only if apps/web/public/icon.svg changed
    npm run web                         # copies apps/web/dist into app-dist
    npx electron-builder --mac --universal
    npx electron-builder --win --x64
    npx electron-builder --linux deb --x64

Artifacts land in release/ (not committed).

## First launch warnings (unsigned builds)

- macOS: the app is not signed or notarized, so Gatekeeper says it cannot verify the app. Control-click (right-click) AdLucem.app, choose Open, then Open again. If the app was downloaded in a zip and macOS reports it as damaged, run `xattr -dr com.apple.quarantine /Applications/AdLucem.app`.
- Windows: SmartScreen shows "Windows protected your PC". Choose More info, then Run anyway.
- Linux: `sudo apt install ./AdLucem-0.1.0-linux-amd64.deb`, then start AdLucem from the launcher or run `adlucem`.
