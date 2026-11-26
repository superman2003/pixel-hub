const { app, BrowserWindow, dialog, ipcMain, nativeImage, shell, Tray, Menu } = require('electron');
const { randomBytes } = require('node:crypto');
const { resolve } = require('node:path');

let hub;
let window;
let tray;
let isClosing = false;
let appOrigin = null;
const sessionToken = randomBytes(32).toString('hex');

function installRestrictions() {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (url === 'https://github.com/superman2003/pixel-hub') shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (!appOrigin || new URL(url).origin !== appOrigin) event.preventDefault();
    });
  });
}

async function createWindow(baseUrl) {
  window = new BrowserWindow({
    width: 1500, height: 960, minWidth: 950, minHeight: 660,
    backgroundColor: '#11111a', title: 'Pixel Hub', show: false, autoHideMenuBar: true,
    webPreferences: {
      preload: resolve(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      additionalArguments: ['--pixel-hub-token=' + sessionToken]
    }
  });
  window.once('ready-to-show', () => window.show());
  await window.loadURL(baseUrl);
}

app.whenReady().then(async () => {
  installRestrictions();
  const { createHub } = await import('./server.mjs');
  const demo = process.env.PIXEL_HUB_DEMO === '1';
  const database = resolve(app.getPath('userData'), demo ? 'demo.sqlite' : 'pixel-hub.sqlite');
  hub = createHub({ database, token: sessionToken, dataPath: app.getPath('userData'), demo });
  await new Promise((resolveListen, rejectListen) => {
    hub.server.once('error', rejectListen);
    hub.server.listen(0, '127.0.0.1', resolveListen);
  });
  const { port } = hub.server.address();
  appOrigin='http://127.0.0.1:'+port;
  await createWindow(appOrigin+'/?token='+encodeURIComponent(sessionToken));
  tray = new Tray(nativeImage.createFromPath(resolve(__dirname, '../public/icon.png')));
  tray.setToolTip('Pixel Hub · local agent workspace');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Pixel Hub', click: () => window?.show() },
    { type: 'separator' },
    { label: 'Quit', click: () => { isClosing = true; app.quit(); } }
  ]));
  tray.on('double-click', () => window?.show());
  app.on('activate', () => { if (window && window.isDestroyed() === false) window.show(); });
}).catch(error => {
  dialog.showErrorBox('Pixel Hub failed to start', error.message);
  app.quit();
});

ipcMain.handle('pixel-hub:choose-workspace', async () => {
  const result = await dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] });
  return result.canceled ? null : result.filePaths[0] ?? null;
});
ipcMain.handle('pixel-hub:get-app-version', () => app.getVersion());

app.on('before-quit', event => {
  if (isClosing || !hub) return;
  event.preventDefault();
  isClosing = true;
  hub.close().finally(() => app.quit());
});
