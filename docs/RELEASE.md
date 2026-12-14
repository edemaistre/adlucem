# Desktop release 0.1.0

Built on 2026-12-14 on macOS (Apple silicon) with Electron 45.7.0 and electron-builder 26.18.0. All artifacts are unsigned. Source: apps/desktop. Output folder: apps/desktop/release/ (git-ignored).

## Artifacts

| File | Size (bytes) | sha256 |
|---|---|---|
| AdLucem-0.1.0-mac-universal.dmg | 224218333 | 8d23f18865fe00443552190fed1ab1e203f8373c87cbc81526c217aff7a2028a |
| AdLucem-0.1.0-mac-universal.zip | 217356969 | f7fae15459baad2da7891d083b6fe1fbcc4ece0b9a4704d4be2b61afbd3280dc |
| AdLucem-0.1.0-win-x64.zip | 154105658 | 0fc4d2ef7bcae5c4d45d593d27e62d5bbcb98e83b0af0258902ae46df5b70bf1 |
| AdLucem-Setup-0.1.0-win-x64.exe (NSIS installer) | 122394539 | 931f3ba85cef8c82966b9679ef39af1edfc2ee4078ac660e21225f8d80ac1beb |
| AdLucem-0.1.0-linux-amd64.deb | 102229712 | d475ac884f040348a07b32177a747a7d3890f53e7eb6e05445170f72195bf831 |

## Rebuild

From the repo root, `pnpm -s build`. Then in apps/desktop: `npm install`, `npm run web`, and

    npx electron-builder --mac --universal
    npx electron-builder --win --x64
    npx electron-builder --linux deb --x64

The .deb is built by electron-builder through fpm (downloaded automatically on macOS). make-deb.mjs was not needed.

## Verified

macOS app (release/mac-universal/AdLucem.app, run on this machine, arm64 slice), driven over the remote debugging port:
- Window title AdLucem, page URL app://adlucem/, 1440x900 inner size, top bar 52 px high.
- --titlebar-inset-left computed as 78px, first top bar item starts at x=92 (14 px padding plus the inset).
- First launch (empty profile): intro dialog shown. After Start: dial view with the Guided panel, screenshot taken.
- Second launch with the same profile: no intro, localStorage keys adlucem.welcome.v1 and adlucem.ui.v1 still present.
- Unknown path without extension returns 200 with index.html, a missing .js file returns 404.
- Service worker: registers under app://adlucem/ when asked; the app also fills its Cache API cache. Everything is local, so the app works offline.
- Request log over two launches (216 requests): only app:// and local file reads inside app.asar. No http, https or ws request.
- Mach-O universal (x86_64 and arm64), bundle id com.adlucem.app, version 0.1.0, copyright AdLucem, ad hoc linker signature only.
- Screenshots and results.json: /private/tmp/claude-501/s/083823655272/scratchpad/packager/.

Windows (structure only): AdLucem.exe is PE32+ x86-64 GUI, app.asar present, zip holds 74 entries. Installer is a PE32 Nullsoft self-extracting archive.
Linux (structure only): .deb re-read with ar and tar. Members in order debian-binary (2.0), control.tar.xz, data.tar.xz. Control: Package adlucem, Version 0.1.0, Architecture amd64, Maintainer AdLucem <noreply@adlucem.invalid>, the requested Depends list, Installed-Size 282372. Data: /opt/AdLucem/adlucem (ELF 64-bit x86-64, mode 755), resources/app.asar, /usr/share/applications/adlucem.desktop, /usr/share/icons/hicolor/512x512/apps/adlucem.png. The postinst links /usr/bin/adlucem and sets chrome-sandbox to 4755 only on systems without user namespaces (mode 755 inside the archive).

## Not verified

- The Windows zip, the Windows installer and the .deb were not launched or installed (no Windows or Linux machine, no wine, no dpkg here).
- The packaged macOS app was not launched from the dmg, only from the unpacked .app; the x86_64 slice was not run. The native traffic lights were not captured in a screenshot (the screenshots come from the page, not the OS window frame).
- Windows and Linux use the default OS frame with insets 0. The CSS also allows a 138 px right inset for a title bar overlay on those systems; it is not used.
- Windows .exe has the stock Electron icon and version resource: editing them needs wine on a Mac (signAndEditExecutable false). The window and installer shortcuts use the AdLucem icon only where the OS reads it from the package.

## Unsigned builds

- macOS Gatekeeper: control-click AdLucem.app, Open, Open. For a quarantined download that is reported as damaged: `xattr -dr com.apple.quarantine /Applications/AdLucem.app`.
- Windows SmartScreen: More info, then Run anyway.
- Linux, on the owner's machine: `sudo apt install ./AdLucem-0.1.0-linux-amd64.deb`, then run `adlucem`.

## 0.1.1 (2026-12-14)
Built by `.github/workflows/release.yml` on macOS, Windows and Linux runners from the same commit as the web build; each packed app is launched once and its build stamp checked. Adds Spanish, German and Italian and the interface fixes made since 0.1.0. Checksums: SHA256SUMS.txt attached to the release. Apps are still unsigned.
