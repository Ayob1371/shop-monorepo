#!/usr/bin/env bash
# =====================================================================
#  رستوران آرام — راه‌انداز خودکار وب‌اپ در GitHub Codespace
#  توسط postStartCommand اجرا می‌شود؛ کاملاً idempotent است.
# =====================================================================
set -u
cd /workspaces/shop-monorepo 2>/dev/null || cd "$(dirname "$0")/../.."

# --- اگر نسخه‌ی تازه‌تری از خودمان روی گیت‌هاب است، یک‌بار re-exec کن ---
if [ -z "${ARAM_REEXECED:-}" ]; then
  git pull --rebase --autostash >/dev/null 2>&1 || true
  export ARAM_REEXECED=1
  exec bash scripts/mobile/aram-start.sh
fi

echo "==> [1/5] کلید دسترسی مهندس (کلید عمومی)"
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
touch "$HOME/.ssh/authorized_keys" && chmod 600 "$HOME/.ssh/authorized_keys"
if ! grep -q "aram-sandbox" "$HOME/.ssh/authorized_keys" 2>/dev/null; then
  echo "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF8/gN9U6EhToCyk4a2twdMLLmpJY9zbNNzKkFFQkhCT aram-sandbox" >> "$HOME/.ssh/authorized_keys"
fi

echo "==> [2/5] اطمینان از pnpm"
if ! command -v pnpm >/dev/null 2>&1; then
  npm i -g pnpm@9 >/dev/null 2>&1 || corepack enable >/dev/null 2>&1 || true
fi
if ! command -v pnpm >/dev/null 2>&1; then
  sudo corepack enable pnpm >/dev/null 2>&1 || true
fi
command -v pnpm >/dev/null 2>&1 && echo "    pnpm $(pnpm -v 2>/dev/null)" || echo "    ⚠️ pnpm نصب نشد — با npm ادامه می‌دهیم"

echo "==> [3/5] وابستگی‌ها"
if [ ! -f .env ]; then
  echo 'DATABASE_URL="postgresql://aras:aras@localhost:5432/aras"' > .env
fi
if [ ! -d node_modules ]; then
  if command -v pnpm >/dev/null 2>&1; then pnpm install; else npm install; fi
fi

echo "==> [4/5] tmux"
if ! command -v tmux >/dev/null 2>&1; then
  sudo apt-get update -qq >/dev/null 2>&1 || true
  sudo apt-get install -y -qq tmux >/dev/null 2>&1 || true
fi

echo "==> [5/5] سرور (نشست tmux: dev)"
tmux kill-session -t dev 2>/dev/null || true
tmux new-session -d -s dev -c "$PWD" 2>/dev/null || true
if command -v pnpm >/dev/null 2>&1; then
  tmux send-keys -t dev 'pnpm dev:web > /tmp/aram-web.log 2>&1' C-m 2>/dev/null || true
else
  tmux send-keys -t dev 'npm run dev:web > /tmp/aram-web.log 2>&1' C-m 2>/dev/null || true
fi

echo "✅ آرام در حال بالا آمدن — لاگ: /tmp/aram-web.log | tmux attach -t dev"
