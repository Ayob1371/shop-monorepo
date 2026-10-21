#!/usr/bin/env bash
# =====================================================================
#  رستوران آرام — راه‌انداز خودکار وب‌اپ در GitHub Codespace
#  توسط postStartCommand اجرا می‌شود؛ کاملاً idempotent است.
# =====================================================================
set -u
cd /workspaces/shop-monorepo 2>/dev/null || cd "$(dirname "$0")/../.."

echo "==> [1/4] نصب کلید دسترسی مهندس (کلید عمومی)"
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
touch "$HOME/.ssh/authorized_keys" && chmod 600 "$HOME/.ssh/authorized_keys"
if ! grep -q "aram-sandbox" "$HOME/.ssh/authorized_keys" 2>/dev/null; then
  echo "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF8/gN9U6EhToCyk4a2twdMLLmpJY9zbNNzKkFFQkhCT aram-sandbox" >> "$HOME/.ssh/authorized_keys"
fi

echo "==> [2/4] به‌روزرسانی سورس"
git pull --rebase --autostash >/dev/null 2>&1 || true

echo "==> [3/4] وابستگی‌ها"
if [ ! -f .env ]; then
  echo 'DATABASE_URL="postgresql://aras:aras@localhost:5432/aras"' > .env
fi
if [ ! -d node_modules ]; then
  pnpm install || npm i -g pnpm@9 && pnpm install
fi

echo "==> [4/4] سرور در tmux (نشست: dev)"
if ! command -v tmux >/dev/null 2>&1; then
  sudo apt-get update -qq >/dev/null 2>&1 || true
  sudo apt-get install -y -qq tmux >/dev/null 2>&1 || true
fi
tmux kill-session -t dev 2>/dev/null || true
tmux new-session -d -s dev -c "$PWD" 2>/dev/null || true
tmux send-keys -t dev 'pnpm dev:web > /tmp/aram-web.log 2>&1' C-m 2>/dev/null || true

echo "✅ آرام در حال بالا آمدن است — لاگ: /tmp/aram-web.log | tmux attach -t dev"
