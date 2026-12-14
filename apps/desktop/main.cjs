'use strict';
const { app, BrowserWindow, Menu, protocol, net, shell, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const SCHEME = 'app';
const HOST = 'adlucem';
const ORIGIN = `${SCHEME}://${HOST}/`;
const WEB_ROOT = path.join(__dirname, 'app-dist');
const isMac = process.platform === 'darwin';

app.setName('AdLucem');
// Fixed user data folder name so localStorage stays under one origin and one profile.
app.setPath('userData', path.join(app.getPath('appData'), 'AdLucem'));
if (process.env.ADLUCEM_USER_DATA) app.setPath('userData', process.env.ADLUCEM_USER_DATA);

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, allowServiceWorkers: true, stream: true } },
]);

/** Optional request log used by the packaging test: every request Chromium makes for a page is appended here. */
const requestLog = process.env.ADLUCEM_REQUEST_LOG || '';

function resolveFile(urlPath) {
  let rel = decodeURIComponent(urlPath);
  if (rel.endsWith('/') || rel === '') rel += 'index.html';
  const full = path.normalize(path.join(WEB_ROOT, rel));
  if (full !== WEB_ROOT && !full.startsWith(WEB_ROOT + path.sep)) return null;
  if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  // Unknown path without a file extension: single page app fallback.
  if (!path.extname(rel)) return path.join(WEB_ROOT, 'index.html');
  return null;
}

function registerProtocol() {
  protocol.handle(SCHEME, (request) => {
    const url = new URL(request.url);
    if (url.host !== HOST) return new Response('Not found', { status: 404 });
    const file = resolveFile(url.pathname);
    if (!file) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function insetCss() {
  // The CSS in apps/web reads these two custom properties (tokens.css).
  if (isMac) return ':root{--titlebar-inset-left:78px !important;--titlebar-inset-right:0px !important;}';
  return ':root{--titlebar-inset-left:0px !important;--titlebar-inset-right:0px !important;}';
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'AdLucem',
    show: false,
    backgroundColor: '#f3efe4',
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 18 } } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('dom-ready', () => { win.webContents.insertCSS(insetCss()).catch(() => {}); });
  win.on('page-title-updated', (e) => { e.preventDefault(); win.setTitle('AdLucem'); });

  const openExternal = (url) => { if (/^https?:|^mailto:/.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) { e.preventDefault(); openExternal(url); }
  });

  const query = process.env.ADLUCEM_QUERY || '';
  win.loadURL(ORIGIN + query);
  if (process.env.ADLUCEM_SMOKE) runSmoke(win, process.env.ADLUCEM_SMOKE);
  return win;
}

/**
 * Packaging smoke test (CI): once the page has loaded, write what the window shows to the given file as JSON and quit.
 * Exit code 0 when the application rendered (guided screen or welcome dialog present), 1 otherwise.
 */
function runSmoke(win, outFile) {
  const finish = (result, code) => {
    try { fs.writeFileSync(outFile, JSON.stringify(result, null, 2)); } catch { /* ignore */ }
    app.exit(code);
  };
  setTimeout(() => finish({ ok: false, reason: 'timeout' }, 1), 45000);
  win.webContents.on('did-finish-load', () => {
    setTimeout(async () => {
      try {
        const info = await win.webContents.executeJavaScript(`(async () => ({
          title: document.title,
          lang: document.documentElement.lang,
          rendered: !!document.querySelector('[data-testid="guided"], [data-testid="welcome-dialog"]'),
          build: document.documentElement.dataset.build || null,
          origin: location.origin,
          platform: navigator.platform,
        }))()`);
        finish({ ok: info.rendered, ...info, electron: process.versions.electron, os: process.platform, arch: process.arch }, info.rendered ? 0 : 1);
      } catch (e) {
        finish({ ok: false, reason: String(e) }, 1);
      }
    }, 3000);
  });
  win.webContents.on('did-fail-load', (_e, code, desc) => finish({ ok: false, reason: `load failed ${code} ${desc}` }, 1));
}

function buildMenu() {
  const template = [
    ...(isMac ? [{ label: 'AdLucem', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(isMac ? [{ role: 'front' }] : [{ role: 'close' }])] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !process.env.ADLUCEM_USER_DATA) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [w] = BrowserWindow.getAllWindows();
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => {
    // No permission is granted except clipboard.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-read' || permission === 'clipboard-sanitized-write'));
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'clipboard-read' || permission === 'clipboard-sanitized-write');
    if (requestLog) {
      session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
        try { fs.appendFileSync(requestLog, details.url + '\n'); } catch { /* ignore */ }
        cb({});
      });
    }
    registerProtocol();
    buildMenu();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
}
