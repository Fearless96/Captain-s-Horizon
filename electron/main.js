// Electron entry point for Captain's Horizon (Windows desktop build)
// Includes a small auto-updater: on start it asks GitHub for the latest release of
// Fearless96/Captain-s-Horizon and, if that release carries newer game files, downloads them
// into the user's data folder and offers a restart. The .exe itself never has to be replaced.
const { app, BrowserWindow, Menu, shell, dialog, net, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const REPO = 'Fearless96/Captain-s-Horizon';
const GAME_FILES = ['index.html', 'style.css', 'game.bundle.js', 'version.json'];

app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');

const builtinDir = path.join(__dirname, 'game');
const updatesRoot = () => path.join(app.getPath('userData'), 'game-updates');

function readVersion(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8')).version || '0.0.0'; } catch { return '0.0.0'; }
}
function cmpVer(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
}
function complete(dir) { return GAME_FILES.every(f => fs.existsSync(path.join(dir, f))); }

// newest complete game folder: downloaded update if newer than the built-in files
function gameDir() {
  let best = builtinDir, bestV = readVersion(builtinDir);
  try {
    for (const d of fs.readdirSync(updatesRoot())) {
      const full = path.join(updatesRoot(), d);
      if (!complete(full)) continue;
      const v = readVersion(full);
      if (cmpVer(v, bestV) > 0) { best = full; bestV = v; }
    }
  } catch { /* no updates folder yet */ }
  return { dir: best, version: bestV };
}

function fetchBuf(url) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, redirect: 'follow' });
    req.setHeader('User-Agent', 'CaptainsHorizon-Updater');
    req.setHeader('Accept', url.includes('api.github.com') ? 'application/vnd.github+json' : 'application/octet-stream');
    req.on('response', res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => res.statusCode >= 200 && res.statusCode < 300 ? resolve(Buffer.concat(chunks)) : reject(new Error('HTTP ' + res.statusCode)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

let downloaded = null; // version downloaded during this session (waiting for a restart)
async function checkForUpdate(win, current, manual = false) {
  try {
    const rel = JSON.parse((await fetchBuf(`https://api.github.com/repos/${REPO}/releases/latest`)).toString('utf8'));
    const latest = (rel.tag_name || '').replace(/^v/, '');
    if (!latest || cmpVer(latest, current) <= 0) return { status: 'uptodate', current, latest };
    if (downloaded && cmpVer(downloaded, latest) >= 0) { if (manual) await offerRestart(win, latest, ''); return { status: 'downloaded', latest }; }
    const assets = {};
    for (const a of rel.assets || []) assets[a.name] = a.browser_download_url;
    if (!GAME_FILES.every(f => assets[f])) return { status: 'pending', latest };
    const dest = path.join(updatesRoot(), latest);
    const tmp = dest + '.part';
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    for (const f of GAME_FILES) fs.writeFileSync(path.join(tmp, f), await fetchBuf(assets[f]));
    if (cmpVer(readVersion(tmp), current) <= 0) { fs.rmSync(tmp, { recursive: true, force: true }); return { status: 'uptodate', current, latest }; }
    fs.rmSync(dest, { recursive: true, force: true });
    fs.renameSync(tmp, dest);
    // keep only the newest two downloaded versions
    const dirs = fs.readdirSync(updatesRoot()).filter(d => !d.endsWith('.part') && complete(path.join(updatesRoot(), d))).sort((a, b) => cmpVer(b, a));
    for (const d of dirs.slice(2)) fs.rmSync(path.join(updatesRoot(), d), { recursive: true, force: true });
    downloaded = latest;
    if (win.isDestroyed()) return { status: 'downloaded', latest };
    await offerRestart(win, latest, (rel.body || '').slice(0, 600));
    return { status: 'downloaded', latest };
  } catch (e) {
    console.log('Update check skipped:', e.message);
    return { status: 'error', message: e.message };
  }
}
let inflight = null; // one check at a time (start-up check and button share it)
function runCheck(win, current, manual) {
  if (!inflight) inflight = checkForUpdate(win, current, manual).finally(() => { inflight = null; });
  return inflight;
}
async function offerRestart(win, latest, notes) {
  {
    const r = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1,
      title: "Captain's Horizon update",
      message: `Version ${latest} has been downloaded.`,
      detail: (notes ? notes + '\n\n' : '') + 'Restart now to use it? (Save your game first if you are at sea.) Otherwise it will be used the next time you start the game.'
    });
    if (r.response === 0) { app.relaunch(); app.exit(0); }
  }
}

function createWindow() {
  const { dir, version } = gameDir();
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 1024, minHeight: 640,
    backgroundColor: '#0a1a26', show: false,
    title: "Captain's Horizon",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  Menu.setApplicationMenu(null);
  ipcMain.removeHandler('check-update');
  ipcMain.handle('check-update', () => runCheck(win, version, true));
  win.loadFile(path.join(dir, 'index.html'), { query: { v: version } });
  win.once('ready-to-show', () => { win.maximize(); win.show(); setTimeout(() => runCheck(win, version, false), 4000); });
  // F11 toggles fullscreen, Ctrl+Shift+I opens devtools for troubleshooting
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.key === 'I' && input.control && input.shift) win.webContents.toggleDevTools();
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
