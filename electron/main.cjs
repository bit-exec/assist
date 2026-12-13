const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  Notification,
  shell,
  nativeImage,
} = require('electron');
const path = require('path');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let assistantName = 'V.Y.O.M.';

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function getIconPath() {
  return path.join(__dirname, 'icon.png');
}

function showAndSummon(mode = 'dump') {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('vyom:summon', { mode });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 420,
    minHeight: 620,
    backgroundColor: '#09090B',
    icon: getIconPath(),
    autoHideMenuBar: true,
    title: `${assistantName} — Personal Intelligence`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.VYOM_DEV_URL) {
    mainWindow.loadURL(process.env.VYOM_DEV_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  // Open external links in system browser, never inside Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(getIconPath()).resize({
    width: 16,
    height: 16,
  });
  tray = new Tray(icon);
  tray.setToolTip(assistantName);

  const menu = Menu.buildFromTemplate([
    {
      label: `Open ${assistantName}`,
      click: () => showAndSummon('focus'),
    },
    {
      label: 'Quick Brain Dump (Ctrl+Shift+Space)',
      click: () => showAndSummon('dump'),
    },
    {
      label: 'Voice HUD',
      click: () => showAndSummon('voice'),
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
    }
  });
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractPageSummary(html, url) {
  const ogTitle = html.match(
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
  );
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMeta =
    html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
    ) ||
    html.match(
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i
    );

  const rawTitle = (ogTitle?.[1] || titleTag?.[1] || '').trim();
  const title = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ');
  const description = decodeHtmlEntities((descMeta?.[1] || '').trim()).replace(
    /\s+/g,
    ' '
  );

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  const excerpt = decodeHtmlEntities(stripped)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 5000);

  return { ok: true, title, description, excerpt, url };
}

ipcMain.handle('native:fetch-url', async (_event, targetUrl) => {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Unsupported URL protocol' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);

    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }

    const text = await res.text();
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/plain') || contentType.includes('application/json')) {
      return {
        ok: true,
        title: parsed.hostname,
        description: '',
        excerpt: text.slice(0, 5000),
        url: parsed.toString(),
      };
    }

    return extractPageSummary(text, parsed.toString());
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Fetch failed',
    };
  }
});

ipcMain.handle('native:notify', (_event, { title, body }) => {
  if (Notification.isSupported()) {
    new Notification({
      title: title || assistantName,
      body: body || '',
      icon: getIconPath(),
    }).show();
    return true;
  }
  return false;
});

ipcMain.handle('native:set-name', (_event, name) => {
  if (typeof name === 'string' && name.trim()) {
    assistantName = name.trim();
    if (mainWindow) {
      mainWindow.setTitle(`${assistantName} — Personal Intelligence`);
    }
    if (tray) {
      tray.setToolTip(assistantName);
    }
  }
});

ipcMain.handle('native:window-control', (_event, action) => {
  if (!mainWindow) return;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  } else if (action === 'close') {
    mainWindow.hide();
  }
});

app.whenReady().then(() => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.vyom.secondbrain');
  }

  createWindow();
  createTray();

  try {
    globalShortcut.register('CommandOrControl+Shift+Space', () => {
      showAndSummon('dump');
    });
  } catch {
    // ignore if hotkey already claimed by another OS app
  }
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
  else if (mainWindow) mainWindow.show();
});
