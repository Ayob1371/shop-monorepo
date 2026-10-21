#!/usr/bin/env bash
# =====================================================================
#  رستوران آرام — اجرای سایت روی موبایل (Termux + proot-distro/Ubuntu)
#  این اسکریپت داخل اوبوتوی proot اجرا می‌شود (به‌عنوان root).
#  توکن گیت‌هاب را قبل از اجرا در متغیر ARAM_PAT بگذارید.
#  مثال:
#    export ARAM_PAT="github_pat_xxxxxxxx"
#    bash <(curl -fsSL -H "Authorization: token $ARAM_PAT" \
#      https://raw.githubusercontent.com/Ayob1371/shop-monorepo/main/scripts/mobile/aram-mobile.sh)
# =====================================================================
set -e

PAT="${ARAM_PAT:?خطا: توکن گیت‌هاب تنظیم نشده است — export ARAM_PAT=\"github_pat_...\"}"
APP="${ARAM_DIR:-/root/aram}"

echo ""
echo "==> [1/5] بررسی Node.js (نیاز: نسخه ۲۰ به بالا)"
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v\([0-9]*\).*/\1/')" -lt 20 ]; then
  apt-get update -y
  apt-get install -y curl git ca-certificates gnupg
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
echo "    node $(node -v)"

echo "==> [2/5] نصب pnpm"
command -v pnpm >/dev/null 2>&1 || npm i -g pnpm >/dev/null
echo "    pnpm $(pnpm -v)"

echo "==> [3/5] دریافت سورس از گیت‌هاب"
if [ ! -d "$APP/.git" ]; then
  git clone --depth 1 "https://Ayob1371:${PAT}@github.com/Ayob1371/shop-monorepo.git" "$APP"
else
  echo "    قبلاً کلون شده — به‌روزرسانی..."
  git -C "$APP" pull --rebase || true
fi
cd "$APP"

echo "==> [4/5] نصب وابستگی‌ها (بسته به اینترنت ۳ تا ۸ دقیقه)"
pnpm install
if [ ! -f .env ]; then
  echo 'DATABASE_URL="postgresql://aras:aras@localhost:5432/aras"' > .env
fi
pnpm -C packages/database exec prisma generate \
  || echo "    ⚠️ prisma generate رد شد — فرانت‌اند با داده mock کار می‌کند و مشکلی نیست"

echo "==> [5/5] راه‌اندازی سرور"
echo ""
echo "  ┌─────────────────────────────────────────────────┐"
echo "  │  ✅  مرورگر گوشی را باز کنید:                    │"
echo "  │                                                  │"
echo "  │        http://localhost:3000                     │"
echo "  │                                                  │"
echo "  │  توقف سرور: Ctrl+C                               │"
echo "  │  اجرای مجدد:  cd /root/aram && pnpm exec next dev -H 0.0.0.0"
echo "  └─────────────────────────────────────────────────┘"
echo ""

export NEXT_TELEMETRY_DISABLED=1
export NODE_OPTIONS="--max-old-space-size=2048"
exec pnpm exec next dev -H 0.0.0.0
