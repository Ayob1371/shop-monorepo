#!/bin/sh
# pack-resources.sh — ساخت بایگانی‌های وابستگی برای electron-builder
# electron-builder پوشه‌های node_modules را در extraResources حذف می‌کند؛
# بنابراین وابستگی‌ها tar می‌شوند و موتور در نخستین اجرا استخراج‌شان می‌کند.
# اجرا از ریشهٔ مخزن:  sh desktop/scripts/pack-resources.sh
set -e
cd "$(dirname "$0")/.."
[ -d engine-node-modules/node_modules ] || { echo "ابتدا: (cd engine-node-modules && npm install --omit=dev)"; exit 1; }
[ -d resources/app-server/node_modules ] || { echo "ابتدا app-server را مطابق desktop/README.md مونتاژ کنید"; exit 1; }
tar czf resources/engine-modules.tar.gz -C engine-node-modules node_modules
tar czf resources/app-server-node-modules.tar.gz -C resources/app-server node_modules
echo "بایگانی‌ها ساخته شد: resources/engine-modules.tar.gz + resources/app-server-node-modules.tar.gz"
