# ADR-0005 Storage and sharing

Status: accepted for the overnight run 2026-12-12 (owner review pending, see docs/MORNING_REVIEW.md).

Local autosave in localStorage (small JSON documents) behind a storage adapter interface, open and save as a .adlucem.json file (files named .gnomon.json, from before the rename to AdLucem, still open; the importer reads the content, not the name) through download and file input (File System Access API when available), and share by link: the document is serialised to minified JSON, compressed with deflate (fflate, MIT) and carried base64url in the URL fragment, so no server ever sees it. Offline use through a service worker that precaches the production build.
