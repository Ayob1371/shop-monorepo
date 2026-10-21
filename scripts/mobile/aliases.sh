#!/usr/bin/env bash
# =====================================================================
#  رستوران آرام — نصب aliasهای استاندارد (Termux + Ubuntu/proot)
#  یک بار در ترموکس اجرا شود؛ هر دو سمت را تنظیم می‌کند (idempotent).
#  هر زمان فراموش کردید چه دارید:  shop-where
# =====================================================================
set -e

PREFIX_PATH="${PREFIX:-/data/data/com.termux/files/usr}"
MARK_T="# --- aram aliases (termux side) ---"

# ریخت ریشه اوبونتوی proot را از ترموکس پیدا کن (فایل‌ها مستقیم قابل نوشتن‌اند)
ROOTFS="$(ls -d "${PREFIX_PATH}"/var/lib/proot-distro/installed-rootfs/ubuntu* 2>/dev/null | head -1 || true)"

if [ -n "$ROOTFS" ]; then
  MODE="termux"
elif [ "$(id -u)" = "0" ] && [ -f /root/.bashrc ]; then
  MODE="ubuntu"
else
  echo "❌ نه ترموکس با proot-distro پیدا شد و نه داخل اوبونتوی proot هستید."
  exit 1
fi

echo "==> محیط: $MODE"

if [ "$MODE" = "ubuntu" ]; then
  # ---------- فقط سمت اوبونتو ----------
  if ! grep -q "aram aliases (ubuntu side)" /root/.bashrc 2>/dev/null; then
    cat >> /root/.bashrc << 'UAEOF'
# --- aram aliases (ubuntu side) ---
alias shop-start='cd /root/aram && pnpm exec next dev -H 0.0.0.0'
alias shop-stop="pkill -f 'next dev' 2>/dev/null; echo 'server stopped'"
alias shop-log='tail -n 40 -f /root/aram/dev.log'
alias shop-update='cd /root/aram && git pull --rebase && pnpm install'
alias shop-where='cat /root/.bashrc | grep -A7 "aram aliases"'
UAEOF
    echo "✅ aliasهای اوبونتو به /root/.bashrc اضافه شد"
  else
    echo "• سمت اوبونتو از قبل نصب بود"
  fi
  echo "برای فعال‌سازی:  source ~/.bashrc"
  exit 0
fi

# ---------- حالت ترموکس: هر دو سمت ----------
if ! grep -q "aram aliases (termux side)" "$HOME/.bashrc" 2>/dev/null; then
  cat >> "$HOME/.bashrc" << TAEOF
${MARK_T}
alias shop='proot-distro login ubuntu'
shop-do() { proot-distro login ubuntu -- bash -lc "$*"; }
dev-up() { shop-do 'mkdir -p /root/aram; cd /root/aram && setsid nohup pnpm exec next dev -H 0.0.0.0 > /root/aram/dev.log 2>&1 & sleep 4; tail -n 12 /root/aram/dev.log'; }
stop-shop() { shop-do "pkill -f 'next dev' 2>/dev/null; echo 'server stopped'"; }
shop-log() { shop-do 'tail -n 40 -f /root/aram/dev.log'; }
shop-where() {
  echo "── Termux (~/.bashrc) ──"
  grep -nE "^alias shop=|^shop-do|^dev-up|^stop-shop|^shop-log|^shop-where" "\$HOME/.bashrc"
  echo "── Ubuntu (/root/.aram-aliases) ──"
  cat "${ROOTFS}/root/.aram-aliases" 2>/dev/null || true
}
TAEOF
  echo "✅ aliasهای ترموکس به ~/.bashrc اضافه شد"
else
  echo "• سمت ترموکس از قبل نصب بود"
fi

# سمت اوبونتو: فایل جدا + یک خط source در .bashrc
if [ ! -f "${ROOTFS}/root/.aram-aliases" ]; then
  cat > "${ROOTFS}/root/.aram-aliases" << 'UAEOF'
# --- aram aliases (ubuntu side) ---
alias shop-start='cd /root/aram && pnpm exec next dev -H 0.0.0.0'
alias shop-stop="pkill -f 'next dev' 2>/dev/null; echo 'server stopped'"
alias shop-log='tail -n 40 -f /root/aram/dev.log'
alias shop-update='cd /root/aram && git pull --rebase && pnpm install'
alias shop-where='cat /root/.bashrc | grep -A7 "aram aliases"'
UAEOF
  echo "✅ فایل /root/.aram-aliases ساخته شد"
else
  echo "• فایل .aram-aliases از قبل بود"
fi
if [ -f "${ROOTFS}/root/.bashrc" ] && ! grep -q "aram-aliases" "${ROOTFS}/root/.bashrc"; then
  echo '[ -f /root/.aram-aliases ] && . /root/.aram-aliases' >> "${ROOTFS}/root/.bashrc"
  echo "✅ source خط به /root/.bashrc اضافه شد"
fi

echo ""
echo "🎉 نصب کامل شد. فعال‌سازی:  source ~/.bashrc"
echo ""
echo "   راهنمای سریع:"
echo "   shop          → ورود به اوبونتو"
echo "   shop-start    → (داخل اوبونتو) روشن‌کردن سرور"
echo "   dev-up        → (از ترموکس) روشن‌کردن سرور در پس‌زمینه + نمایش لاگ"
echo "   stop-shop     → خاموش‌کردن سرور"
echo "   shop-log      → دنبال‌کردن زنده لاگ"
echo "   shop-update   → git pull + نصب وابستگی‌ها"
echo "   shop-where    → نمایش همه aliasها (وقتی فراموش کردید!)"
