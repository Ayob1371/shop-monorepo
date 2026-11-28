// preload.cjs — پل امن: وضعیت دسکتاپ + دریافت خطای راه‌اندازی برای نمایش در صفحه
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aramDesktop', {
  isDesktop: true,
  platform: process.platform,
  onBootError: (cb) => {
    ipcRenderer.on('boot-error', (_e, msg) => { try { cb(String(msg || '')); } catch (_) {} });
  },
});
