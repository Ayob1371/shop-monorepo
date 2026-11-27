# آرام — نسخهٔ دسکتاپ (لینوکس مینت)

نرم‌افزار نصب‌شدنی مدیریت و حسابداری رستوران آرام. کل موتور (پایگاه داده + سرور برنامه) روی خودِ سیستم رستوران اجرا می‌شود؛ بدون اینترنت کامل کار می‌کند و پنجرهٔ برنامه به‌صورت اپ مستقل باز می‌شود (بدون مرورگر، بدون آدرس‌بار).

## معماری

| لایه | فناوری | مجوز |
|---|---|---|
| پوستهٔ پنجره | Electron 45 | MIT |
| موتور دیتابیس | PostgreSQL 17 جاسازی‌شده (embedded-postgres) | MIT |
| سرور برنامه | Next.js standalone (همان کد آرام) | — |
| نصب‌کننده | electron-builder (deb + AppImage) | MIT |

- **داده‌ها** در `~/.config/Aram/engine/pgdata` می‌ماند (خروجی با کپی همین پوشه).
- **نخستین اجرا:** پایگاه داده ساخته می‌شود، مگرها اعمال می‌شوند و حساب مدیر اول ساخته می‌شود.
- **حساب پیش‌فرض مدیر:** `09045079825` / `Aram@1404` — پس از اولین ورود، رمز را عوض کنید.
- پورت‌های داخلی: برنامه 3742، دیتابیس 3743 (فقط روی 127.0.0.1).

## ساخت از سورس (روی هر لینوکس glibc مثل مینت)

```bash
# پیش‌نیاز: node 20+ و npm
# ۱) سرور برنامه
DESKTOP_BUILD=1 npx next build            # در ریشهٔ مخزن
mkdir -p desktop/resources
cp -r .next/standalone desktop/resources/app-server
cp -r .next/static desktop/resources/app-server/.next/static
cp -r public desktop/resources/app-server/public
# ۲) مگرها
for d in packages/database/prisma/migrations/*/; do
  cp "$d/migration.sql" "desktop/resources/prisma-migrations/$(basename "$d").sql"
done
# ۳) ماژول‌های موتور
cd desktop/engine-node-modules && npm install --omit=dev && cd ..
# ۴) تست موتور بدون رابط گرافیکی
node engine/selftest.cjs --resources resources --data /tmp/aram-test
# ۵) نصب‌کننده‌ها
npm install
npx electron-builder --linux deb AppImage
```

خروجی در `desktop/dist/`: فایل `.deb` برای نصب روی مینت و `.AppImage` برای اجرای بدون نصب.

## پوشه‌های کلیدی

- `main.cjs` — پنجرهٔ برنامه، سینی سیستم، مدیریت خطا
- `engine/engine.cjs` — چرخهٔ حیات موتور: دیتابیس، مگر، سید، سرور، ری‌استارت خودکار
- `engine/selftest.cjs` — تست کامل بدون رابط گرافیکی
- `docs/INSTALL-MINT.md` — راهنمای نصب گام‌به‌گام روی مینت
