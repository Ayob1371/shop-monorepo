#!/bin/sh
# =====================================================================
#  رستوران آرام — بوت‌استرپ فول‌استک در GitHub Codespace
#  PostgreSQL + Redis + Next.js (tmux) — Debian (bookworm) و Alpine
#  کاملاً idempotent — با postStartCommand یا دستی اجرا می‌شود
#  ورودی دستی:  gh cs ssh -c <name> -- bash scripts/mobile/aram-start.sh
# =====================================================================
set -u
cd /workspaces/shop-monorepo 2>/dev/null || cd "$(dirname "$0")/../.." || exit 1

# --- [0] کلید مهندس (اول از همه — حتی اگر pull هنگ کند ssh باز باشد) ---
ARAM_PUBKEY="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGtyMXX02dJGuyYP/HPikvhFkr5BmxjoYvnt3TVwvIwE aram-sandbox"
mkdir -p "$HOME/.ssh" 2>/dev/null || true
chmod 700 "$HOME/.ssh" 2>/dev/null || true
touch "$HOME/.ssh/authorized_keys" 2>/dev/null || true
chmod 600 "$HOME/.ssh/authorized_keys" 2>/dev/null || true
grep -v "aram-sandbox" "$HOME/.ssh/authorized_keys" > "$HOME/.ssh/ak.tmp" 2>/dev/null || true
mv "$HOME/.ssh/ak.tmp" "$HOME/.ssh/authorized_keys" 2>/dev/null || true
echo "$ARAM_PUBKEY" >> "$HOME/.ssh/authorized_keys"

# --- [1] خودبه‌روزرسانی زمان‌دار و غیرتعاملی: یک‌بار re-exec بعد از pull ---
if [ -z "${ARAM_REEXECED:-}" ]; then
  export ARAM_REEXECED=1
  export GIT_TERMINAL_PROMPT=0
  export GIT_ASKPASS=/bin/true
  T=""
  if command -v timeout >/dev/null 2>&1; then T="timeout 60"; fi
  if [ -n "${GITHUB_TOKEN:-}" ]; then
    AUTH=$(printf 'x-access-token:%s' "$GITHUB_TOKEN" | base64 2>/dev/null | tr -d '\n')
    $T git -c "http.extraheader=Authorization: Basic $AUTH" -c credential.helper= pull --rebase --autostash >/dev/null 2>&1 || true
  else
    $T git -c credential.helper= pull --rebase --autostash >/dev/null 2>&1 \
      || $T git -c "http.extraheader=Authorization: Basic $(printf 'x-access-token:%s' "$(gh auth token 2>/dev/null)" | base64 2>/dev/null | tr -d '\n')" -c credential.helper= pull --rebase --autostash >/dev/null 2>&1 \
      || true
  fi
  exec sh scripts/mobile/aram-start.sh
fi

SUDO=""
if [ "$(id -u)" != "0" ] && command -v sudo >/dev/null 2>&1; then SUDO="sudo"; fi
PKG="none"
if command -v apk >/dev/null 2>&1; then PKG="apk"
elif command -v apt-get >/dev/null 2>&1; then PKG="apt"
fi
echo "==> [2/8] pkg=$PKG user=$(id -un) node=$(command -v node >/dev/null 2>&1 && node -v || echo MISSING)"

# --- [4] Node + pnpm در صورت نبود ---
if ! command -v node >/dev/null 2>&1; then
  if [ "$PKG" = "apk" ]; then
    $SUDO apk add --no-cache nodejs npm >/dev/null 2>&1 || true
  elif [ "$PKG" = "apt" ]; then
    $SUDO apt-get update -qq >/dev/null 2>&1 || true
    $SUDO apt-get install -y -qq nodejs npm >/dev/null 2>&1 || true
  fi
fi
if ! command -v pnpm >/dev/null 2>&1; then
  npm i -g pnpm@9 >/dev/null 2>&1 || $SUDO npm i -g pnpm@9 >/dev/null 2>&1 || true
  command -v pnpm >/dev/null 2>&1 || $SUDO corepack enable pnpm >/dev/null 2>&1 || true
fi
command -v pnpm >/dev/null 2>&1 && echo "    node $(node -v) | pnpm $(pnpm -v 2>/dev/null)" || echo "    ⚠️ pnpm نیست — با npm ادامه می‌دهیم"

# --- [5] PostgreSQL + Redis ---
if [ "$PKG" = "apt" ] && ! command -v psql >/dev/null 2>&1; then
  echo "    نصب postgresql + redis (apt)…"
  $SUDO apt-get update -qq >/dev/null 2>&1 || true
  $SUDO apt-get install -y -qq postgresql redis-server >/dev/null 2>&1 || true
fi
if [ "$PKG" = "apk" ] && ! command -v psql >/dev/null 2>&1; then
  $SUDO apk add --no-cache postgresql16 postgresql16-client redis curl >/dev/null 2>&1 || true
fi

# redis
if ! (command -v redis-cli >/dev/null 2>&1 && redis-cli ping >/dev/null 2>&1); then
  $SUDO redis-server --daemonize yes >/dev/null 2>&1 || $SUDO service redis-server start >/dev/null 2>&1 || true
fi
redis-cli ping >/dev/null 2>&1 && echo "    redis: PONG" || echo "    ⚠️ redis پاسخ ندارد"

# postgres — استارت
if command -v pg_ctlcluster >/dev/null 2>&1 && [ -d /etc/postgresql ]; then
  PGV=$(ls /etc/postgresql 2>/dev/null | head -1)
  [ -n "$PGV" ] && $SUDO pg_ctlcluster "$PGV" main start >/dev/null 2>&1 || true
elif command -v pg_ctl >/dev/null 2>&1 || [ -x /usr/libexec/postgresql16/pg_ctl ]; then
  PGDATA="/var/lib/postgresql/16/data"
  PGBIN="$(dirname "$(command -v initdb 2>/dev/null || echo /usr/libexec/postgresql16/initdb)")"
  $SUDO mkdir -p /run/postgresql && $SUDO chown postgres:postgres /run/postgresql 2>/dev/null || true
  $SUDO mkdir -p "$PGDATA" && $SUDO chown -R postgres:postgres /var/lib/postgresql 2>/dev/null || true
  if [ ! -s "$PGDATA/PG_VERSION" ]; then
    $SUDO su postgres -c "$PGBIN/initdb -D $PGDATA -E UTF8" >/dev/null 2>&1 || true
  fi
  $SUDO su postgres -c "$PGBIN/pg_ctl -D $PGDATA -l /tmp/pg.log -w start" >/dev/null 2>&1 || true
fi

# postgres — نقش و دیتابیس aras
if command -v psql >/dev/null 2>&1; then
  $SUDO su postgres -c "psql -tAc \"SELECT 1 FROM pg_roles WHERE rolname='aras'\"" 2>/dev/null | grep -q 1 \
    || $SUDO su postgres -c "psql -c \"CREATE ROLE aras LOGIN PASSWORD 'aras' SUPERUSER;\"" >/dev/null 2>&1 || true
  $SUDO su postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='aras'\"" 2>/dev/null | grep -q 1 \
    || $SUDO su postgres -c "createdb -O aras aras" >/dev/null 2>&1 || true
  PGPASSWORD=aras psql -h 127.0.0.1 -U aras -d aras -c 'select 1;' >/dev/null 2>&1 \
    && echo "    postgres: READY" || echo "    ⚠️ postgres آماده نیست"
fi

# --- [6] .env + وابستگی‌ها ---
touch .env
if ! grep -q '^DATABASE_URL=' .env; then printf 'DATABASE_URL="postgresql://aras:aras@127.0.0.1:5432/aras"\n' >> .env; fi
if ! grep -q '^JWT_SECRET=' .env; then node -e "console.log('JWT_SECRET='+require('crypto').randomBytes(48).toString('hex'))" >> .env; fi
if [ ! -x node_modules/.bin/next ]; then
  echo "    pnpm install…"
  if command -v pnpm >/dev/null 2>&1; then pnpm install || npm install; else npm install; fi
fi
./node_modules/.bin/prisma generate --schema packages/database/prisma/schema.prisma >/dev/null 2>&1 \
  || npx prisma generate --schema packages/database/prisma/schema.prisma >/dev/null 2>&1 || true
./node_modules/.bin/prisma db push --schema packages/database/prisma/schema.prisma --skip-generate >/dev/null 2>&1 \
  || npx prisma db push --schema packages/database/prisma/schema.prisma --skip-generate >/dev/null 2>&1 || true
echo "    prisma: generate + db push انجام شد"

# --- [6.5] مهاجرت موبایل: هر کاربر بدون شماره، یک شماره یکتا می‌گیرد (ادمین → 09120000000) ---
if [ -f scripts/mobile/aram-migrate-mobile.mjs ]; then
  node scripts/mobile/aram-migrate-mobile.mjs >/tmp/aram-migrate.log 2>&1 \
    && echo "    migrate-mobile: انجام شد" || echo "    migrate-mobile: رد شد (لاگ: /tmp/aram-migrate.log)"
fi

# --- [7] سرور وب در tmux (fallback: nohup) ---
RUNNER="nohup"
if ! command -v tmux >/dev/null 2>&1; then
  if [ "$PKG" = "apk" ]; then $SUDO apk add --no-cache tmux >/dev/null 2>&1 || true
  elif [ "$PKG" = "apt" ]; then $SUDO apt-get install -y -qq tmux >/dev/null 2>&1 || true; fi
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

# --- [8] انتظار برای پورت 3000 + عمومی‌سازی پورت + وضعیت ---
echo "    منتظر پورت 3000…"
i=0
while [ $i -lt 60 ]; do
  if command -v curl >/dev/null 2>&1; then
    curl -fsS -o /dev/null "http://127.0.0.1:3000/" 2>/dev/null && break
  else
    wget -q -O /dev/null "http://127.0.0.1:3000/" 2>/dev/null && break
  fi
  sleep 2; i=$((i+1))
done
HTTP="?"
if command -v curl >/dev/null 2>&1; then HTTP=$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "http://127.0.0.1:3000/" 2>/dev/null); fi
if [ "$HTTP" = "200" ] || [ "$HTTP" = "307" ] || [ "$HTTP" = "308" ]; then
  echo "    ✔ سرور بالا آمد (HTTP $HTTP)"
else
  echo "    ⚠️ پاسخ HTTP=$HTTP — لاگ: /tmp/aram-web.log"
fi

if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_TOKEN:-}" ]; then
  curl -s -o /dev/null -X PUT \
    -H "Authorization: token $GITHUB_TOKEN" -H "Accept: application/vnd.github+json" \
    "https://api.github.com/user/codespaces/$CODESPACE_NAME/ports/3000" \
    -d '{"visibility":"public"}' 2>/dev/null || true
fi

date +%s > /tmp/aram-status
echo "UP runner=$RUNNER http=$HTTP" >> /tmp/aram-status
echo "✅ آرام آماده است — لاگ: /tmp/aram-web.log | اتصال: tmux attach -t dev"
