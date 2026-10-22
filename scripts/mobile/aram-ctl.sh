#!/usr/bin/env bash
# =====================================================================
# رستوران آرام — کنترل سرور داخل کداسپیس
# توسط دستورهای shop-* ترموکس صدا زده می‌شود؛ دستی هم کار می‌کند:
#   bash /workspaces/shop-monorepo/scripts/mobile/aram-ctl.sh start
# زیرفرمان‌ها: start | stop | status | restart | update | watchdog
# =====================================================================
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/../.." && pwd)"
cd "$ROOT" || exit 1
PORT=3000
FLAG=/tmp/aram-watchdog.enabled

up() { curl -s -o /dev/null --max-time 5 -w '%{http_code}' "http://127.0.0.1:$PORT/" 2>/dev/null; }

do_start() {
  if [ "$(up)" = "200" ]; then
    echo "ALREADY_UP"
  else
    # پروسه‌های نیمه‌مرد را پاک کن
    tmux kill-session -t dev 2>/dev/null || true
    pkill -f 'next-server' 2>/dev/null || true
    sleep 2
    echo "BOOTING — bootstrap کامل: node+pnpm+postgres+redis+prisma+dev"
    bash "$ROOT/scripts/mobile/aram-start.sh"
  fi
  # watchdog را فعال و بالا بیاور (اگر سرور وسط کار افتاد خودش می‌آوردش بالا)
  touch "$FLAG"
  if ! pgrep -f 'aram-ctl.sh watchdog' >/dev/null 2>&1; then
    nohup setsid bash "$ROOT/scripts/mobile/aram-ctl.sh" watchdog >/tmp/aram-watchdog.log 2>&1 </dev/null &
  fi
}

do_stop() {
  rm -f "$FLAG"
  pkill -f 'aram-ctl.sh watchdog' 2>/dev/null || true
  pkill -f 'aram-watchdog.sh'   2>/dev/null || true
  tmux kill-session -t dev 2>/dev/null || true
  pkill -f 'next-server'  2>/dev/null || true
  pkill -f 'next dev'     2>/dev/null || true
  pkill -f 'pnpm dev:web' 2>/dev/null || true
  # صبر تا پورت واقعاً آزاد شود (برای استارت بعدی تمیز)
  for _ in 1 2 3 4 5 6 7 8; do
    [ "$(up)" != "200" ] && break
    sleep 1
  done
  echo "STOPPED"
}

do_status() {
  echo "HTTP:$(up)"
  tmux ls 2>/dev/null || true
  if pgrep -f 'aram-ctl.sh watchdog' >/dev/null 2>&1; then
    echo "watchdog: ON"
  else
    echo "watchdog: OFF"
  fi
}

do_watchdog() {
  [ -f "$FLAG" ] || exit 0
  while [ -f "$FLAG" ]; do
    sleep 30
    [ -f "$FLAG" ] || exit 0
    if [ "$(up)" != "200" ]; then
      echo "$(date -u '+%F %T') DOWN -> auto restart" >> /tmp/aram-watchdog.log
      tmux kill-session -t dev 2>/dev/null || true
      pkill -f 'next-server' 2>/dev/null || true
      bash "$ROOT/scripts/mobile/aram-start.sh" >> /tmp/aram-boot.log 2>&1
    fi
  done
}

case "${1:-status}" in
  start)   do_start ;;
  stop)    do_stop ;;
  status)  do_status ;;
  restart) do_stop; sleep 1; do_start ;;
  watchdog) do_watchdog ;;
  update)
    git pull --rebase --autostash -q origin main 2>/dev/null || true
    do_stop; sleep 1; do_start
    ;;
  *) echo "usage: aram-ctl.sh {start|stop|status|restart|update}"; exit 1 ;;
esac
