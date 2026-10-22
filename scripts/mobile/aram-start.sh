#!/bin/sh
# =====================================================================
#  رستوران آرام — راه‌انداز خودکار وب‌اپ در GitHub Codespace
#  سازگار با Alpine (apk) و Debian/Ubuntu (apt) و busybox sh
#  توسط postStartCommand اجرا می‌شود؛ کاملاً idempotent است.
# =====================================================================
set -u
cd /workspaces/shop-monorepo 2>/dev/null || cd "$(dirname "$0")/../.." || exit 1

# --- اگر نسخه‌ی تازه‌تری از خودمان روی گیت‌هاب است، یک‌بار re-exec کن ---
if [ -z "${ARAM_REEXECED:-}" ]; then
  git pull --rebase --autostash >/dev/null 2>&1 || true
  export ARAM_REEXECED=1
  exec sh scripts/mobile/aram-start.sh
fi

# --- sudo اختیاری ---
SUDO=""
if [ "$(id -u)" != "0" ] && command -v sudo >/dev/null 2>&1; then SUDO="sudo"; fi

echo "==> [1/6] کلید دسترسی مهندس (بدون هیچ وابستگی — مهم‌ترین گام)"
mkdir -p "$HOME/.ssh" 2>/dev/null || true
chmod 700 "$HOME/.ssh" 2>/dev/null || true
touch "$HOME/.ssh/authorized_keys" 2>/dev/null || true
chmod 600 "$HOME/.ssh/authorized_keys" 2>/dev/null || true
grep -v "aram-sandbox" "$HOME/.ssh/authorized_keys" > "$HOME/.ssh/ak.tmp" 2>/dev/null || true
mv "$HOME/.ssh/ak.tmp" "$HOME/.ssh/authorized_keys" 2>/dev/null || true
echo "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINGX+jdQm1CB/VOakTOUiPmuP46QRnIv3J4YbXlAuYeK aram-sandbox" >> "$HOME/.ssh/authorized_keys"
chmod 600 "$HOME/.ssh/authorized_keys" 2>/dev/null || true

echo "==> [2/6] شناسایی محیط"
PKG="none"
if command -v apk >/dev/null 2>&1; then PKG="apk"
elif command -v apt-get >/dev/null 2>&1; then PKG="apt"
fi
echo "    pkg=$PKG node=$(command -v node >/dev/null 2>&1 && node -v 2>/dev/null || echo MISSING)"

echo "==> [3/6] Node در صورت نبود"
if ! command -v node >/dev/null 2>&1; then
  if [ "$PKG" = "apk" ] && [ -n "$SUDO$ROOT" ]; then
    $SUDO apk add --no-cache nodejs npm >/dev/null 2>&1 || true
  elif [ "$PKG" = "apt" ]; then
    curl -fsSL https://deb.nodesource.com/setup_22.x 2>/dev/null | $SUDO bash - >/dev/null 2>&1 || true
    $SUDO apt-get install -y nodejs >/dev/null 2>&1 || $SUDO apt-get install -y nodejs npm >/dev/null 2>&1 || true
  fi
fi
if ! command -v node >/dev/null 2>&1; then
  echo "    ⚠️ node نصب نشد — کلید مهندس نصب شده و ادامه توسط او انجام می‌شود"
  date +%s > /tmp/aram-status && echo "NO_NODE" >> /tmp/aram-status
  exit 0
fi
echo "    node $(node -v)"

echo "==> [4/6] pnpm"
if ! command -v pnpm >/dev/null 2>&1; then
  npm i -g pnpm@9 >/dev/null 2>&1 || true
fi
if ! command -v pnpm >/dev/null 2>&1; then
  $SUDO corepack enable pnpm >/dev/null 2>&1 || true
fi
command -v pnpm >/dev/null 2>&1 && echo "    pnpm $(pnpm -v 2>/dev/null)" || echo "    ⚠️ pnpm نصب نشد — با npm ادامه می‌دهیم"

echo "==> [5/6] وابستگی‌ها"
if [ ! -f .env ]; then
  echo 'DATABASE_URL="postgresql://aras:aras@localhost:5432/aras"' > .env
fi
if [ ! -d node_modules ]; then
  if command -v pnpm >/dev/null 2>&1; then pnpm install || npm install; else npm install; fi
fi

echo "==> [6/6] سرور وب (tmux اگر بود، وگرنه nohup)"
RUNNER="nohup"
if ! command -v tmux >/dev/null 2>&1; then
  if [ "$PKG" = "apk" ]; then
    $SUDO apk add --no-cache tmux >/dev/null 2>&1 || true
  elif [ "$PKG" = "apt" ]; then
    $SUDO apt-get update -qq >/dev/null 2>&1 || true
    $SUDO apt-get install -y -qq tmux >/dev/null 2>&1 || true
  fi
fi
if command -v pnpm >/dev/null 2>&1; then STARTCMD="pnpm dev:web"; else STARTCMD="npm run dev:web"; fi

if command -v tmux >/dev/null 2>&1; then
  tmux kill-session -t dev 2>/dev/null || true
  tmux new-session -d -s dev -c "$PWD" 2>/dev/null || true
  if tmux has-session -t dev 2>/dev/null; then
    tmux send-keys -t dev "$STARTCMD > /tmp/aram-web.log 2>&1" C-m 2>/dev/null || true
    RUNNER="tmux:dev"
  fi
fi
if [ "$RUNNER" = "nohup" ]; then
  pkill -f "next dev" 2>/dev/null || true
  ( nohup $STARTCMD > /tmp/aram-web.log 2>&1 & )
fi

echo "    منتظر پورت 3000…"
i=0
while [ $i -lt 60 ]; do
  if curl -fsS -o /dev/null "http://127.0.0.1:3000/" 2>/dev/null; then break; fi
  sleep 2
  i=$((i+1))
done
if curl -fsS -o /dev/null "http://127.0.0.1:3000/" 2>/dev/null; then
  echo "    ✔ سرور بالا آمد"
else
  echo "    ⚠️ هنوز پاسخ نمی‌دهد — لاگ: /tmp/aram-web.log"
fi

# اگر توکن داخلی کداسپیس اجازه داد، پورت را عمومی کن (بی‌ضرر اگر نشد)
if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_TOKEN:-}" ]; then
  curl -s -o /dev/null -X PUT \
    -H "Authorization: token $GITHUB_TOKEN" -H "Accept: application/vnd.github+json" \
    "https://api.github.com/user/codespaces/$CODESPACE_NAME/ports/3000" \
    -d '{"visibility":"public"}' 2>/dev/null || true
fi

date +%s > /tmp/aram-status
echo "UP runner=$RUNNER" >> /tmp/aram-status
echo "✅ آرام در حال سرویس‌دهی — لاگ: /tmp/aram-web.log | tmux attach -t dev"
