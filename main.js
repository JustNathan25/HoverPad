const { app, BrowserWindow, ipcMain, clipboard, shell, Tray, Menu, nativeImage, globalShortcut, safeStorage, session, dialog } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const https = require('https');

app.setName('HoverPad');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.hoverpad.desktop');
}

function getUnpackedAssetPath(...segments) {
  const candidateUnpacked = path.join(__dirname.replace(/app\.asar$/, 'app.asar.unpacked'), ...segments);
  if (fs.existsSync(candidateUnpacked)) return candidateUnpacked;
  return path.join(__dirname, ...segments);
}

function getAppIcon() {
  const candidates = [
    getUnpackedAssetPath('assets', 'icon.ico'),
    getUnpackedAssetPath('assets', 'icon.png'),
    path.join(__dirname, 'assets', 'icon.png'),
    path.join(__dirname, 'src', 'icon.png'),
    path.join(__dirname, 'assets', 'icon.ico')
  ];
  for (const p of candidates) {
    try {
      const img = nativeImage.createFromPath(p);
      if (img && !img.isEmpty()) return img;
    } catch (_e) {}
  }
  return undefined;
}

process.on('uncaughtException', (err) => {
  console.error('[HoverPad Main] Uncaught exception:', err?.stack || err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[HoverPad Main] Unhandled rejection:', reason);
});

const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com/JustNathan25/HoverPad/main';
const LOCAL_VERSION_FILE = path.join(__dirname, 'version.json');
const OTA_APP_DIR = path.join(app.getPath('userData'), 'ota-app');
const OTA_VERSION_FILE = path.join(OTA_APP_DIR, 'version.json');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let stateSaveTimer = null;
let updateCheckInterval = null;

// Map of noteId -> BrowserWindow for individual Pinned Floating Notes
const pinnedNoteWindows = new Map();

// Persisted Desktop Window & Auto-Update State
const stateFilePath = path.join(app.getPath('userData'), 'hoverpad-window-state.json');
const authSessionFilePath = path.join(app.getPath('userData'), 'auth-session.json');

function readAuthStore() {
  try {
    if (!fs.existsSync(authSessionFilePath)) return {};
    const raw = fs.readFileSync(authSessionFilePath, 'utf8');
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && parsed.__enc && typeof parsed.data === 'string' && safeStorage.isEncryptionAvailable()) {
      const decrypted = safeStorage.decryptString(Buffer.from(parsed.data, 'base64'));
      return JSON.parse(decrypted || '{}');
    }
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_e) {
    return {};
  }
}

function writeAuthStore(storeObj) {
  try {
    fs.mkdirSync(path.dirname(authSessionFilePath), { recursive: true });
    const jsonStr = JSON.stringify(storeObj || {});
    let outStr = jsonStr;
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(jsonStr).toString('base64');
      outStr = JSON.stringify({ __enc: true, data: encrypted });
    }
    fs.writeFileSync(authSessionFilePath, outStr, 'utf8');
  } catch (e) {
    console.warn('Could not persist auth session store:', e.message);
  }
}

const defaultDesktopState = {
  width: 1180,
  height: 760,
  x: undefined,
  y: undefined,
  closeToTray: true,
  launchAtStartup: false,
  autoUpdate: true
};

function loadDesktopState() {
  try {
    if (fs.existsSync(stateFilePath)) {
      const raw = JSON.parse(fs.readFileSync(stateFilePath, 'utf8'));
      return {
        ...defaultDesktopState,
        width: Math.max(340, Number(raw.width) || 1180),
        height: Math.max(420, Number(raw.height) || 760),
        x: raw.x,
        y: raw.y,
        closeToTray: raw.closeToTray !== undefined ? Boolean(raw.closeToTray) : true,
        launchAtStartup: Boolean(raw.launchAtStartup),
        autoUpdate: raw.autoUpdate !== undefined ? Boolean(raw.autoUpdate) : true
      };
    }
  } catch (e) {
    console.warn('Could not load saved state:', e);
  }
  return { ...defaultDesktopState };
}

let desktopState = loadDesktopState();

function readJsonSafe(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (_e) {
    // Ignore malformed JSON
  }
  return null;
}

function getActiveAppRoot() {
  const bundled = readJsonSafe(LOCAL_VERSION_FILE);
  const ota = readJsonSafe(OTA_VERSION_FILE);
  const otaIndex = path.join(OTA_APP_DIR, 'src', 'index.html');
  const otaVendor = path.join(OTA_APP_DIR, 'src', 'vendor-supabase.js');
  if (
    ota &&
    ota.version &&
    fs.existsSync(otaIndex) &&
    fs.existsSync(otaVendor) &&
    (!bundled || compareSemver(ota.version, bundled.version) >= 0)
  ) {
    return OTA_APP_DIR;
  }
  return __dirname;
}

function getLocalVersionManifest() {
  const activeRoot = getActiveAppRoot();
  const activeManifest = readJsonSafe(path.join(activeRoot, 'version.json'));
  if (activeManifest) return activeManifest;
  const bundledManifest = readJsonSafe(LOCAL_VERSION_FILE);
  if (bundledManifest) return bundledManifest;
  return {
    version: app.getVersion() || '2.8.3',
    title: 'HoverPad Desktop',
    notes: []
  };
}

function compareSemver(vA, vB) {
  const partsA = String(vA || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const partsB = String(vB || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const a = partsA[i] || 0;
    const b = partsB[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

const ALLOWED_OTA_HOSTS = new Set([
  'raw.githubusercontent.com',
  'objects.githubusercontent.com'
]);

const ALLOWED_OTA_FILES = new Set([
  'version.json',
  'src/index.html',
  'src/styles.css',
  'src/app.js',
  'src/note-pad.html',
  'src/note-pad.js',
  'src/manifest.json',
  'src/icon.png',
  'assets/icon.png',
  'assets/icon.ico'
]);

const MAX_OTA_FILE_BYTES = 5 * 1024 * 1024; // 5 MB safety cap

function isAllowedOtaUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'https:' && ALLOWED_OTA_HOSTS.has(parsed.hostname);
  } catch (_e) {
    return false;
  }
}

function fetchUrlBuffer(urlStr, redirectDepth = 0) {
  return new Promise((resolve, reject) => {
    if (redirectDepth > 3) {
      reject(new Error('Too many redirects'));
      return;
    }
    if (!isAllowedOtaUrl(urlStr)) {
      reject(new Error('Blocked disallowed update host'));
      return;
    }
    const req = https.get(
      `${urlStr}${urlStr.includes('?') ? '&' : '?'}t=${Date.now()}`,
      {
        headers: {
          'User-Agent': 'HoverPad-Desktop-Updater',
          'Cache-Control': 'no-cache'
        }
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          fetchUrlBuffer(res.headers.location, redirectDepth + 1).then(resolve).catch(reject);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} when fetching update`));
          return;
        }
        const chunks = [];
        let totalBytes = 0;
        res.on('data', (chunk) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.length;
          if (totalBytes > MAX_OTA_FILE_BYTES) {
            req.destroy(new Error('Update file exceeded size limit'));
            return;
          }
          chunks.push(buf);
        });
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );
    req.on('error', reject);
    req.setTimeout(12000, () => {
      req.destroy(new Error('Update check timed out'));
    });
  });
}

async function fetchUrlText(urlStr, redirectDepth = 0) {
  const buf = await fetchUrlBuffer(urlStr, redirectDepth);
  return buf.toString('utf8');
}

// =====================================================================
// LIVE OVER-THE-AIR (OTA) GITHUB AUTO-UPDATER
// Updates allowlisted app files in-place with strict path-traversal checks
// =====================================================================
async function downloadAndApplyOtaUpdate(remoteManifest) {
  const requested = Array.isArray(remoteManifest?.files) && remoteManifest.files.length > 0
    ? remoteManifest.files
    : Array.from(ALLOWED_OTA_FILES);

  // Enforce strict allowlist so remote manifests can never write arbitrary or executable files
  const filesToSync = requested
    .map((f) => String(f || '').replace(/\\/g, '/').trim())
    .filter((f) => ALLOWED_OTA_FILES.has(f));

  // Always write OTA updates to the writable userData/ota-app directory (works even inside packaged app.asar!)
  const targetDirs = [OTA_APP_DIR];
  const isInsideAsar = __dirname.toLowerCase().includes('.asar');
  if (!isInsideAsar) {
    targetDirs.push(__dirname);
  }

  // Ensure bundled local dependencies (e.g. vendor-supabase.js) exist in OTA_APP_DIR
  const bundledDeps = ['src/vendor-supabase.js', 'src/icon.png', 'assets/icon.png', 'assets/icon.ico'];
  for (const depRel of bundledDeps) {
    try {
      const srcFile = path.join(__dirname, depRel);
      const dstFile = path.join(OTA_APP_DIR, depRel);
      if (fs.existsSync(srcFile) && !fs.existsSync(dstFile)) {
        fs.mkdirSync(path.dirname(dstFile), { recursive: true });
        fs.copyFileSync(srcFile, dstFile);
      }
    } catch (_e) {
      // Ignore copy fallback errors
    }
  }

  for (const safeRel of filesToSync) {
    if (safeRel === 'version.json') continue; // Written last as atomic completion marker
    const rawBuffer = await fetchUrlBuffer(`${GITHUB_RAW_BASE}/${safeRel}?t=${Date.now()}`);
    for (const baseDir of targetDirs) {
      try {
        const resolvedBase = path.resolve(baseDir);
        const destPath = path.resolve(resolvedBase, safeRel);
        if (!destPath.startsWith(resolvedBase + path.sep)) {
          continue;
        }
        const destFolder = path.dirname(destPath);
        if (!fs.existsSync(destFolder)) {
          fs.mkdirSync(destFolder, { recursive: true });
        }
        fs.writeFileSync(destPath, rawBuffer);
      } catch (writeErr) {
        console.warn(`Could not write ${safeRel} to ${baseDir}:`, writeErr.message);
      }
    }
  }

  // Always write version.json last so getActiveAppRoot() only activates a complete update
  try {
    fs.mkdirSync(OTA_APP_DIR, { recursive: true });
    fs.writeFileSync(OTA_VERSION_FILE, JSON.stringify(remoteManifest, null, 2), 'utf8');
  } catch (verErr) {
    console.warn('Could not write OTA version.json:', verErr.message);
  }

  return true;
}

async function checkForAppUpdates({ manual = false, applyNow = false } = {}) {
  const localManifest = getLocalVersionManifest();
  try {
    const remoteJsonStr = await fetchUrlText(`${GITHUB_RAW_BASE}/version.json?t=${Date.now()}`);
    const remoteManifest = JSON.parse(remoteJsonStr);
    const cmp = compareSemver(remoteManifest.version, localManifest.version);
    const hasUpdate = cmp > 0;

    if (hasUpdate && (desktopState.autoUpdate || applyNow)) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('updater:status', {
          status: 'downloading',
          localVersion: localManifest.version,
          remoteManifest
        });
      }

      await downloadAndApplyOtaUpdate(remoteManifest);

      const resultPayload = {
        status: 'downloaded',
        hasUpdate: true,
        autoApplied: true,
        localVersion: remoteManifest.version,
        previousVersion: localManifest.version,
        remoteManifest
      };

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('updater:status', resultPayload);
      }
      return resultPayload;
    }

    const statusPayload = {
      status: hasUpdate ? 'available' : 'up-to-date',
      hasUpdate,
      autoApplied: false,
      localVersion: localManifest.version,
      remoteManifest,
      manual
    };

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updater:status', statusPayload);
    }
    return statusPayload;
  } catch (err) {
    const errPayload = {
      status: 'error',
      hasUpdate: false,
      localVersion: localManifest.version,
      error: err.message,
      manual
    };
    if (mainWindow && !mainWindow.isDestroyed() && manual) {
      mainWindow.webContents.send('updater:status', errPayload);
    }
    return errPayload;
  }
}

function saveDesktopStateImmediate() {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMaximized()) {
      const b = mainWindow.getBounds();
      if (b.width >= 800 && b.height >= 500) {
        desktopState.width = b.width;
        desktopState.height = b.height;
      }
      desktopState.x = b.x;
      desktopState.y = b.y;
    }
    fs.writeFileSync(stateFilePath, JSON.stringify(desktopState, null, 2), 'utf8');
  } catch (e) {
    console.warn('Could not save desktop state:', e);
  }
}

function scheduleSaveDesktopState() {
  if (stateSaveTimer) clearTimeout(stateSaveTimer);
  stateSaveTimer = setTimeout(saveDesktopStateImmediate, 350);
}

// Register hoverpad:// custom deep-link protocol for seamless OAuth redirect back to desktop
if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('hoverpad', process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient('hoverpad');
}

// Brand the Windows hoverpad:// protocol registry entry as "HoverPad" instead of "Electron"
if (process.platform === 'win32') {
  const iconTarget = app.isPackaged ? process.execPath : getUnpackedAssetPath('assets', 'icon.ico');
  const regCommands = [
    ['add', 'HKCU\\Software\\Classes\\hoverpad', '/ve', '/t', 'REG_SZ', '/d', 'URL:HoverPad', '/f'],
    ['add', 'HKCU\\Software\\Classes\\hoverpad\\DefaultIcon', '/ve', '/t', 'REG_SZ', '/d', `${iconTarget},0`, '/f'],
    ['add', 'HKCU\\Software\\Classes\\hoverpad\\Application', '/v', 'ApplicationName', '/t', 'REG_SZ', '/d', 'HoverPad', '/f'],
    ['add', 'HKCU\\Software\\Classes\\hoverpad\\shell\\open', '/v', 'FriendlyAppName', '/t', 'REG_SZ', '/d', 'HoverPad', '/f']
  ];
  for (const args of regCommands) {
    execFile('reg.exe', args, { windowsHide: true }, () => {});
  }
}

function hardenBrowserWindow(win) {
  if (!win || win.isDestroyed()) return;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, navUrl) => {
    if (typeof navUrl !== 'string' || !navUrl.startsWith('file://')) {
      event.preventDefault();
    }
  });
}

function handleDeepLinkUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string' || urlStr.length > 4096) return;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'hoverpad:' || parsed.hostname !== 'auth' || parsed.pathname !== '/callback') {
      return;
    }
  } catch (_e) {
    return;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('oauth-deep-link', urlStr);
  }
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    const deepLink = commandLine.find((arg) => typeof arg === 'string' && arg.startsWith('hoverpad://'));
    if (deepLink) handleDeepLinkUrl(deepLink);
  });
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleDeepLinkUrl(url);
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: desktopState.width || 1180,
    height: desktopState.height || 760,
    x: desktopState.x,
    y: desktopState.y,
    minWidth: 380,
    minHeight: 460,
    frame: false,
    transparent: false,
    backgroundColor: '#ececf0',
    icon: getAppIcon(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  hardenBrowserWindow(mainWindow);
  mainWindow.loadFile(path.join(getActiveAppRoot(), 'src', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    const startupDeepLink = process.argv.find((arg) => typeof arg === 'string' && arg.startsWith('hoverpad://'));
    if (startupDeepLink) handleDeepLinkUrl(startupDeepLink);

    // Check for GitHub OTA updates 3 seconds after startup, and every 15 minutes
    setTimeout(() => {
      checkForAppUpdates({ manual: false });
    }, 3000);

    if (updateCheckInterval) clearInterval(updateCheckInterval);
    updateCheckInterval = setInterval(() => {
      checkForAppUpdates({ manual: false });
    }, 15 * 60 * 1000);
  });

  mainWindow.on('move', scheduleSaveDesktopState);
  mainWindow.on('resize', scheduleSaveDesktopState);

  mainWindow.on('close', (e) => {
    saveDesktopStateImmediate();
    if (!isQuitting && desktopState.closeToTray && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// =====================================================================
// FLOATING PINNED NOTE WINDOWS (Only individual notes float on screen)
// =====================================================================
function openOrFocusPinnedNoteWindow(notePayload) {
  if (!notePayload || !notePayload.id) return false;
  const noteId = String(notePayload.id);

  if (pinnedNoteWindows.has(noteId)) {
    const existingWin = pinnedNoteWindows.get(noteId);
    if (!existingWin.isDestroyed()) {
      existingWin.show();
      existingWin.focus();
      existingWin.webContents.send('note-pad:data', notePayload);
      return true;
    }
    pinnedNoteWindows.delete(noteId);
  }

  const offset = (pinnedNoteWindows.size % 5) * 26;

  const noteWin = new BrowserWindow({
    width: 390,
    height: 460,
    minWidth: 280,
    minHeight: 240,
    x: 80 + offset,
    y: 80 + offset,
    frame: false,
    transparent: false,
    backgroundColor: notePayload.theme === 'dark' ? '#14141b' : '#ffffff',
    icon: getAppIcon(),
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  noteWin.setAlwaysOnTop(true, 'screen-saver');
  noteWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  hardenBrowserWindow(noteWin);
  pinnedNoteWindows.set(noteId, noteWin);

  noteWin.loadFile(path.join(getActiveAppRoot(), 'src', 'note-pad.html'), {
    query: { noteId }
  });

  noteWin.once('ready-to-show', () => {
    if (!noteWin.isDestroyed()) {
      noteWin.show();
      noteWin.webContents.send('note-pad:data', notePayload);
    }
  });

  noteWin.webContents.on('did-finish-load', () => {
    if (!noteWin.isDestroyed()) {
      noteWin.webContents.send('note-pad:data', notePayload);
    }
  });

  noteWin.on('closed', () => {
    pinnedNoteWindows.delete(noteId);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('note-window-closed', noteId);
    }
  });

  return true;
}

function closePinnedNoteWindow(noteId) {
  const id = String(noteId);
  if (pinnedNoteWindows.has(id)) {
    const win = pinnedNoteWindows.get(id);
    pinnedNoteWindows.delete(id);
    if (!win.isDestroyed()) {
      win.close();
    }
    return true;
  }
  return false;
}

function createTray() {
  try {
    const trayIcon = getAppIcon();
    if (!trayIcon) return;
    tray = new Tray(trayIcon);
    updateTrayMenu();
    tray.setToolTip('HoverPad — Collaborative Notes & Floating Sticky Snippets');
    tray.on('click', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch (e) {
    console.error('Tray creation warning:', e);
  }
}

function updateTrayMenu() {
  if (!tray) return;
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open HoverPad Workspace',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Check for App Updates Now',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
        checkForAppUpdates({ manual: true });
      }
    },
    {
      label: desktopState.autoUpdate ? '✓ Auto-Update Enabled' : 'Enable Auto-Update',
      click: () => {
        desktopState.autoUpdate = !desktopState.autoUpdate;
        saveDesktopStateImmediate();
        updateTrayMenu();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('auto-update-pref-changed', desktopState.autoUpdate);
        }
      }
    },
    { type: 'separator' },
    {
      label: desktopState.closeToTray ? '✓ Close Button Minimizes to Tray' : 'Close Button Minimizes to Tray',
      click: () => {
        desktopState.closeToTray = !desktopState.closeToTray;
        saveDesktopStateImmediate();
        updateTrayMenu();
      }
    },
    {
      label: desktopState.launchAtStartup ? '✓ Launch at Windows Startup' : 'Launch at Windows Startup',
      click: () => {
        toggleLaunchAtStartup(!desktopState.launchAtStartup);
      }
    },
    { type: 'separator' },
    {
      label: 'Quit HoverPad Completely',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(contextMenu);
}

function toggleLaunchAtStartup(targetState) {
  desktopState.launchAtStartup = typeof targetState === 'boolean' ? targetState : !desktopState.launchAtStartup;
  try {
    app.setLoginItemSettings({
      openAtLogin: desktopState.launchAtStartup,
      path: process.execPath
    });
  } catch (e) {
    console.warn('Could not update login item settings:', e);
  }
  saveDesktopStateImmediate();
  updateTrayMenu();
  return desktopState.launchAtStartup;
}

app.whenReady().then(() => {
  createWindow();
  createTray();

  globalShortcut.register('CommandOrControl+Shift+P', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('global-toggle-active-note-pin');
    }
  });

  globalShortcut.register('CommandOrControl+Shift+V', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('global-quick-paste');
    }
  });

  // Global Quick-Summon HUD toggle (Ctrl+Shift+H or Alt+Shift+Space)
  const toggleSummonMainWindow = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  };
  globalShortcut.register('CommandOrControl+Shift+H', toggleSummonMainWindow);
  globalShortcut.register('Alt+Shift+Space', toggleSummonMainWindow);
});

app.on('before-quit', () => {
  isQuitting = true;
  if (updateCheckInterval) clearInterval(updateCheckInterval);
  saveDesktopStateImmediate();
  try {
    session.defaultSession?.flushStorageData?.();
  } catch (_e) {}
  for (const [, win] of pinnedNoteWindows) {
    if (!win.isDestroyed()) win.destroy();
  }
  pinnedNoteWindows.clear();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Handlers
ipcMain.handle('window:get-desktop-state', () => {
  return {
    ...desktopState,
    localVersionManifest: getLocalVersionManifest(),
    pinnedNoteIds: Array.from(pinnedNoteWindows.keys())
  };
});

ipcMain.handle('window:toggle-close-to-tray', (_event, forceState) => {
  desktopState.closeToTray = typeof forceState === 'boolean' ? forceState : !desktopState.closeToTray;
  saveDesktopStateImmediate();
  updateTrayMenu();
  return desktopState.closeToTray;
});

ipcMain.handle('window:toggle-startup', (_event, forceState) => {
  return toggleLaunchAtStartup(forceState);
});

// Auto-Updater IPC Handlers
ipcMain.handle('updater:toggle-auto', (_event, forceState) => {
  desktopState.autoUpdate = typeof forceState === 'boolean' ? forceState : !desktopState.autoUpdate;
  saveDesktopStateImmediate();
  updateTrayMenu();
  return desktopState.autoUpdate;
});

ipcMain.handle('updater:check', (_event, options) => {
  return checkForAppUpdates({ manual: Boolean(options?.manual), applyNow: Boolean(options?.applyNow) });
});

ipcMain.handle('updater:apply-now', () => {
  return checkForAppUpdates({ manual: true, applyNow: true });
});

ipcMain.handle('updater:reload-app', () => {
  saveDesktopStateImmediate();
  try {
    session.defaultSession?.flushStorageData?.();
  } catch (_e) {}
  isQuitting = true;
  if (updateCheckInterval) clearInterval(updateCheckInterval);
  globalShortcut.unregisterAll();
  // Release single-instance lock BEFORE relaunch so the newly opened HoverPad window is never blocked
  app.releaseSingleInstanceLock();
  app.relaunch({ args: process.argv.slice(1).filter((a) => !a.startsWith('hoverpad://')) });
  app.exit(0);
  return true;
});

// Persistent Disk Auth Session Storage (survives quit/reopen, OTA updates & portable temp dirs)
ipcMain.handle('auth-storage:get', (_event, key) => {
  if (typeof key !== 'string' || !key) return null;
  const store = readAuthStore();
  return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
});

ipcMain.handle('auth-storage:set', (_event, key, value) => {
  if (typeof key !== 'string' || !key) return false;
  const store = readAuthStore();
  store[key] = String(value ?? '');
  writeAuthStore(store);
  return true;
});

ipcMain.handle('auth-storage:remove', (_event, key) => {
  if (typeof key !== 'string' || !key) return false;
  const store = readAuthStore();
  if (Object.prototype.hasOwnProperty.call(store, key)) {
    delete store[key];
    writeAuthStore(store);
  }
  return true;
});

// Floating Note Window IPC Handlers
ipcMain.handle('note-window:open', (_event, notePayload) => {
  return openOrFocusPinnedNoteWindow(notePayload);
});

ipcMain.handle('note-window:close', (_event, noteId) => {
  return closePinnedNoteWindow(noteId);
});

ipcMain.handle('note-window:toggle', (_event, notePayload) => {
  if (!notePayload || !notePayload.id) return { isOpen: false };
  const id = String(notePayload.id);
  if (pinnedNoteWindows.has(id) && !pinnedNoteWindows.get(id).isDestroyed()) {
    closePinnedNoteWindow(id);
    return { isOpen: false, noteId: id };
  }
  openOrFocusPinnedNoteWindow(notePayload);
  return { isOpen: true, noteId: id };
});

ipcMain.handle('note-window:sync-data', (_event, notePayload) => {
  if (!notePayload || !notePayload.id) return false;
  const id = String(notePayload.id);
  const win = pinnedNoteWindows.get(id);
  if (win && !win.isDestroyed()) {
    win.webContents.send('note-pad:data', notePayload);
    return true;
  }
  return false;
});

ipcMain.handle('note-window:broadcast-theme', (_event, theme) => {
  for (const [, win] of pinnedNoteWindows) {
    if (!win.isDestroyed()) {
      win.webContents.send('note-pad:theme', theme);
    }
  }
  return true;
});

ipcMain.handle('note-pad:edit', (_event, editPayload) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('note-pad-edited-from-float', editPayload);
  }
  return true;
});

ipcMain.handle('note-pad:set-opacity', (event, value) => {
  const senderWin = BrowserWindow.fromWebContents(event.sender);
  if (senderWin && !senderWin.isDestroyed()) {
    const clamped = Math.max(0.45, Math.min(1, Number(value) || 1));
    senderWin.setOpacity(clamped);
    return clamped;
  }
  return 1;
});

ipcMain.handle('note-pad:toggle-pin-top', (event, forceState) => {
  const senderWin = BrowserWindow.fromWebContents(event.sender);
  if (senderWin && !senderWin.isDestroyed()) {
    const next = typeof forceState === 'boolean' ? forceState : !senderWin.isAlwaysOnTop();
    senderWin.setAlwaysOnTop(next, next ? 'screen-saver' : 'normal');
    senderWin.setVisibleOnAllWorkspaces(next, { visibleOnFullScreen: true });
    return next;
  }
  return true;
});

ipcMain.handle('note-pad:focus-main', (_event, noteId) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (noteId) {
      mainWindow.webContents.send('focus-note-in-main', noteId);
    }
  }
  return true;
});

ipcMain.handle('window:minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win && !win.isDestroyed()) win.minimize();
});

ipcMain.handle('window:maximize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win || win.isDestroyed()) return false;
  if (win.isMaximized()) {
    win.unmaximize();
    return false;
  } else {
    win.maximize();
    return true;
  }
});

ipcMain.handle('window:close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win && !win.isDestroyed()) win.close();
});

ipcMain.handle('window:quit-app', () => {
  saveDesktopStateImmediate();
  try {
    session.defaultSession?.flushStorageData?.();
  } catch (_e) {}
  isQuitting = true;
  app.quit();
});

ipcMain.handle('clipboard:write', (_event, text) => {
  clipboard.writeText(String(text ?? ''));
  return true;
});

ipcMain.handle('clipboard:write-image', (_event, dataUrl) => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return false;
  try {
    const img = nativeImage.createFromDataURL(dataUrl);
    if (!img || img.isEmpty()) return false;
    clipboard.writeImage(img);
    return true;
  } catch (_e) {
    return false;
  }
});

ipcMain.handle('clipboard:read', () => {
  return clipboard.readText();
});

function downloadMediaToFile(urlStr, destPath, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 4) return reject(new Error('Too many redirects'));
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (_e) {
      return reject(new Error('Invalid media URL'));
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.supabase.co')) {
      return reject(new Error('Unsupported media host'));
    }
    https
      .get(parsed.toString(), { headers: { 'User-Agent': 'HoverPad-Desktop' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          return resolve(downloadMediaToFile(nextUrl, destPath, redirects + 1));
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`Download failed (HTTP ${res.statusCode})`));
        }
        const out = fs.createWriteStream(destPath);
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve(true)));
        out.on('error', (err) => {
          try { fs.unlinkSync(destPath); } catch (_e) {}
          reject(err);
        });
      })
      .on('error', reject);
  });
}

ipcMain.handle('media:save-file', async (event, payload) => {
  try {
    const senderWin = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const rawName = String(payload?.fileName || 'hoverpad-media').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'hoverpad-media';
    const defaultPath = path.join(app.getPath('downloads'), rawName);
    const { canceled, filePath } = await dialog.showSaveDialog(senderWin, {
      title: 'Save Media',
      defaultPath
    });
    if (canceled || !filePath) return { saved: false, canceled: true };

    if (typeof payload?.dataUrl === 'string' && payload.dataUrl.startsWith('data:')) {
      const commaIdx = payload.dataUrl.indexOf(',');
      if (commaIdx === -1) throw new Error('Invalid image data');
      const base64 = payload.dataUrl.slice(commaIdx + 1);
      fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
      return { saved: true, filePath };
    }

    if (typeof payload?.url === 'string' && payload.url.startsWith('https://')) {
      await downloadMediaToFile(payload.url, filePath);
      return { saved: true, filePath };
    }

    return { saved: false, error: 'Missing media source' };
  } catch (err) {
    return { saved: false, error: err?.message || 'Could not save file' };
  }
});

ipcMain.handle('shell:open-external', (_event, url) => {
  if (typeof url !== 'string' || url.length > 2048) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    shell.openExternal(parsed.toString());
    return true;
  } catch (_e) {
    return false;
  }
});
