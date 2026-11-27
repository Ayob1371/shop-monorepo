// preload.cjs — حداقل‌ترین پل امن؛ به صفحه فقط می‌گوید داخل اپ دسکتاپ است
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('aramDesktop', {
  isDesktop: true,
  platform: process.platform,
});
