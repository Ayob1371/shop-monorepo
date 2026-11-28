// main.cjs — پوستهٔ دسکتاپ آرام: موتور محلی + پنجرهٔ مستقل نرم‌افزار
const { app, BrowserWindow, Tray, Menu, dialog, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { Engine } = require('./engine/engine.cjs');

const SERVER_PORT = 3742;
const APP_URL = `http://127.0.0.1:${SERVER_PORT}`;

let win = null;
let tray = null;
let engine = null;
let quitting = false;

const isPackaged = app.isPackaged;
const iconPath = isPackaged
  ? path.join(process.resourcesPath, 'icon.png')
  : path.join(__dirname, 'build', 'icons', '512x512.png');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('ir.aram.desktop');
  app.on('second-instance', showWindow);
  app.whenReady().then(boot);
}

async function boot() {
  engine = new Engine({
    resourcesDir: isPackaged ? process.resourcesPath : path.join(__dirname, 'resources'),
    modulesDir: isPackaged
      ? path.join(process.resourcesPath, 'engine-node-modules')
      : path.join(__dirname, 'engine-node-modules'),
    dataDir: path.join(app.getPath('userData'), 'engine'),
    port: SERVER_PORT,
  });

  createWindow();
  win.loadFile('loading.html');

  try {
    await engine.start();
    if (win && !win.isDestroyed()) await win.loadURL(APP_URL + '/login');
  } catch (err) {
    try { engine.log('BOOT-FAIL: ' + ((err && err.stack) || err)); } catch (_) {}
    if (win && !win.isDestroyed()) {
      win.loadFile('loading.html', { hash: 'error' }).catch(() => {});
      win.webContents.send('boot-error', String(err && err.message || err));
    }
    dialog.showErrorBox(
      'خطای راه‌اندازی آرام',
      'موتور محلی بالا نیامد. از سیستم خارج شده و دوباره اجرا کنید.\n' +
      'اگر تکرار شد این پوشه را برای پشتیبانی بفرستید:\n' + engine.dataDir + '\n\n' +
      String(err && err.message || err)
    );
  }

  createTray();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 940,
    minWidth: 1152,
    minHeight: 720,
    show: false,
    title: 'آرام — مدیریت رستوران',
    backgroundColor: '#0b2e22',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => win.show());
  // ناوبری به بیرون از اپ ممنوع؛ لینک خارجی در مرورگر سیستم باز می‌شود
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(APP_URL) && !url.startsWith('file:')) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(APP_URL)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // ابزار توسعه در نسخهٔ نهایی خاموش
  win.webContents.on('before-input-event', (e, input) => {
    if (isPackaged && input.type === 'keyDown' &&
        (input.key === 'F12' || (input.control && input.shift && (input.key === 'I' || input.key === 'J')))) {
      e.preventDefault();
    }
  });
  // بستن پنجره = رفتن به سینی؛ سیستم صندوق روشن می‌ماند
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function createTray() {
  if (tray || !fs.existsSync(iconPath)) return;
  tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 32, height: 32 }));
  tray.setToolTip('آرام فعال است');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'نمایش آرام', click: showWindow },
    { type: 'separator' },
    { label: 'خروج کامل', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showWindow);
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', async (e) => {
  if (engine) {
    e.preventDefault();
    try { await engine.stop(); } catch (_) {}
    app.exit(0);
  }
});
app.on('window-all-closed', () => { /* سینی فعال می‌ماند */ });
