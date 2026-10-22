#!/data/data/com.termux/files/usr/bin/bash
# =====================================================================
# رستوران آرام — نصب دستورهای shop روی ترموکس (نسخه ۳)
#   gh api repos/Ayob1371/shop-monorepo/contents/scripts/mobile/termux-shop.sh \
#     --jq .content | base64 -d | bash
# =====================================================================
set -e

command -v gh >/dev/null 2>&1 || {
  echo "❌ gh نصب نیست. اول این را بزن:"
  echo "   pkg install gh -y && gh auth login"
  exit 1
}

mkdir -p "$HOME/.config/shop"

cat > "$HOME/.config/shop/shop.sh" << 'SHOPRC'
# --- دستورهای رستوران آرام (نسخه ۳ — فایل تولیدی، دستی ویرایش نکنید) ---
# نکته: همه توابع با زیرخط (underscore) تعریف می‌شوند چون بعضی shell ها
# خط تیره در نام تابع را قبول نمی‌کنند؛ دسترسی با alias انجام می‌شود.

# پاکسازی هر تعریف قدیمی از جلسه‌های قبل
unset -f shop_start shop_stop shop_down shop_status shop_open shop_logs \
         shop_watch shop_update shop_help shop_tunnel 2>/dev/null || true
unset -f shop-start shop-stop shop-run shop-off shop-halt 2>/dev/null || true
unalias shop-start shop-stop shop-run shop-off shop-halt 2>/dev/null || true

export GH_PROMPT_DISABLED=1
SHOP_URL="http://127.0.0.1:3000"
SHOP_PREFER="special-enigma-v6qg464xxj4ghpq64"

# تشخیص خودکار کداسپیس: کش -> کداسپیس اصلی -> اولین کداسپیس ریپو -> ساخت
shop_cs() {
  local cached prefer="$SHOP_PREFER" names cs
  [ -n "${SHOP_CS_OVERRIDE:-}" ] && prefer="$SHOP_CS_OVERRIDE"
  cached=$(cat "$HOME/.config/shop/cs-name" 2>/dev/null)
  names=$(gh cs list --json name -q '.[].name' 2>/dev/null)
  if [ -n "$cached" ] && printf '%s\n' "$names" | grep -qx "$cached"; then
    printf '%s' "$cached"; return 0
  fi
  if printf '%s\n' "$names" | grep -qx "$prefer"; then
    printf '%s' "$prefer" | tee "$HOME/.config/shop/cs-name" >/dev/null; return 0
  fi
  cs=$(printf '%s\n' "$names" | head -1)
  if [ -z "$cs" ]; then
    echo "⚡ هیچ کداسپیسی نداری — دارم یکی می‌سازم (۲ دقیقه)..." >&2
    gh cs create -r Ayob1371/shop-monorepo -b main >/dev/null 2>&1 || true
    cs=$(gh cs list --json name -q '.[0].name' 2>/dev/null | head -1)
  fi
  [ -n "$cs" ] && { printf '%s' "$cs" | tee "$HOME/.config/shop/cs-name" >/dev/null; return 0; }
  return 1
}

shop_r() { # اجرای دستور روی کداسپیس — فقط خروجی دستور
  local cs; cs=$(shop_cs) || return 1
  gh cs ssh -c "$cs" -- "$@" 2>/dev/null
}

_shop_open_browser() {
  if command -v termux-open-url >/dev/null 2>&1; then termux-open-url "$SHOP_URL"
  elif command -v termux-open >/dev/null 2>&1; then termux-open "$SHOP_URL"
  else echo "   مرورگر را باز کن: $SHOP_URL"; fi
}

shop_tunnel() {
  command -v pkill >/dev/null 2>&1 && pkill -f "cs ports forward" 2>/dev/null
  local cs; cs=$(shop_cs) || return 1
  if command -v tmux >/dev/null 2>&1; then
    tmux kill-session -t shoptun 2>/dev/null
    tmux new-session -d -s shoptun "gh cs ports forward -c $cs 3000:3000 > $HOME/.shop-tunnel.log 2>&1"
  else
    (nohup gh cs ports forward -c "$cs" 3000:3000 > "$HOME/.shop-tunnel.log" 2>&1 &)
  fi
  sleep 6
  if curl -s -o /dev/null --max-time 12 "$SHOP_URL"; then
    echo "   • تونل فعال ✅"
  else
    echo "   • تونل هنوز وصل نشده — ۱۰ ثانیه دیگر shop-status بزن"
  fi
}

shop_start() {
  command -v gh >/dev/null 2>&1 || { echo "❌ gh نصب نیست: pkg install gh -y"; return 1; }
  local cs; cs=$(shop_cs) || { echo "❌ کداسپیس پیدا نشد — اینترنت/gh auth را چک کن"; return 1; }
  echo "🤖 کداسپیس: $cs"
  command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock

  # میان‌بر: اگر تونل قبلی هنوز زنده است، کاری نکن
  if curl -s -o /dev/null --max-time 5 "$SHOP_URL"; then
    echo "✅ سایت همین حالا روشن است:  $SHOP_URL"
    _shop_open_browser; return 0
  fi

  echo "🌙 [1/4] بیدارکردن کداسپیس (از طریق API)..."
  gh api --method POST "user/codespaces/$cs/start" >/dev/null 2>&1 || true

  echo "🚀 [2/4] فرمان روشن‌شدن سرور آرام..."
  local st="" try=0
  while [ "$try" -lt 15 ]; do
    st=$(shop_r "if curl -s -o /dev/null --max-time 5 http://127.0.0.1:3000/; then echo ALREADY_UP; else cd /workspaces/shop-monorepo 2>/dev/null || exit 9; (nohup setsid bash /workspaces/shop-monorepo/scripts/mobile/aram-ctl.sh start >/tmp/aram-ctl-start.log 2>&1 </dev/null &); echo BOOTING; fi" | tail -1)
    [ "$st" = "ALREADY_UP" ] && break
    [ "$st" = "BOOTING" ] && break
    printf "."
    sleep 8
    try=$((try+1))
  done
  echo ""
  [ "$st" = "ALREADY_UP" ] && echo "   • سرور از قبل روشن بود ✅"

  echo "⏳ [3/4] انتظار برای بالا آمدن (بوت سرد: ۱ تا ۳ دقیقه)..."
  local code=000 i=0
  while [ "$i" -lt 45 ]; do
    code=$(shop_r "curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:3000/" | tail -1)
    [ "$code" = "200" ] && break
    printf "."
    sleep 8
    i=$((i+1))
  done
  echo ""
  if [ "$code" != "200" ]; then
    echo "❌ سرور بالا نیامد — لاگ: shop-logs"
    return 1
  fi

  echo "🔗 [4/4] ساختن تونل به گوشی..."
  shop_tunnel
  echo ""
  echo "✅ سایت آماده است:  $SHOP_URL"
  _shop_open_browser
}

shop_stop() {
  echo "🔌 قطع تونل..."
  command -v pkill >/dev/null 2>&1 && pkill -f "cs ports forward" 2>/dev/null
  command -v tmux >/dev/null 2>&1 && tmux kill-session -t shoptun 2>/dev/null
  echo "🛑 خاموش‌کردن سرور روی کداسپیس..."
  shop_r "bash /workspaces/shop-monorepo/scripts/mobile/aram-ctl.sh stop"
  echo "✅ همه‌چیز خاموش شد. (روشن‌کردن: shop-start)"
}

shop_down() {
  shop_stop
  local cs; cs=$(shop_cs) || return 1
  echo "🌑 خاموش‌کردن کامل کداسپیس (صرفه‌جویی در ساعت‌ها)..."
  gh api --method POST "user/codespaces/$cs/stop" >/dev/null 2>&1 \
    && echo "   • کداسپیس هم خاموش شد"
  echo "✅ تمام. دفعه بعد فقط: shop-start"
}

shop_status() {
  local cs; cs=$(shop_cs) || { echo "❌ کداسپیس پیدا نشد"; return 1; }
  echo "🤖 کداسپیس: $cs"
  local st; st=$(gh cs list --json name,state -q '.[] | "\(.name) → \(.state)"' 2>/dev/null)
  [ -n "$st" ] && printf '%s\n' "$st" | sed 's/^/   /'
  local code
  code=$(shop_r "curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:3000/" | tail -1)
  if [ "$code" = "200" ]; then
    echo "🖥  سرور آرام: HTTP 200 ✅"
  else
    echo "🖥  سرور آرام: خاموش ❌  (بزن: shop-start)"
  fi
  if curl -s -o /dev/null --max-time 8 "$SHOP_URL"; then
    echo "🔗 تونل گوشی: فعال ✅  →  $SHOP_URL"
  else
    echo "🔗 تونل گوشی: خاموش ❌  (بزن: shop-start)"
  fi
}

shop_open() {
  if curl -s -o /dev/null --max-time 8 "$SHOP_URL"; then
    _shop_open_browser
  else
    echo "⚠️ تونل/سرور خاموش است — اول shop-start بزن"
  fi
}

shop_logs()  { shop_r "tail -n 40 /tmp/aram-web.log 2>/dev/null"; }
shop_watch() { shop_r "tail -n 15 /tmp/aram-watchdog.log 2>/dev/null; tail -n 10 /tmp/aram-boot.log 2>/dev/null"; }
shop_update() {
  echo "⬆️  آپدیت سرور به آخرین نسخه گیت‌هاب..."
  shop_r "cd /workspaces/shop-monorepo && bash scripts/mobile/aram-ctl.sh update"
  echo "✅ آپدیت شد"
}

shop_help() {
  cat << HELP
── دستورهای رستوران آرام ────────────────────────
  shop-start    روشن‌کردن همه‌چیز: کداسپیس + سرور + تونل + بازکردن مرورگر
  shop-stop     خاموش‌کردن تونل و سرور (خود کداسپیس روشن می‌ماند)
  shop-down     خاموش‌کردن کامل شامل خود کداسپیس
  shop-status   وضعیت همه‌چیز
  shop-open     بازکردن سایت در مرورگر (اگر روشن باشد)
  shop-logs     لاگ سرور
  shop-watch    لاگ watchdog و بوت
  shop-update   گیت‌هاب pull + ری‌استارت سرور
  shop-tunnel   ساختن مجدد تونل به‌تنهایی
  shop-help     همین راهنما
─────────────────────────────────────────────────
HELP
}

# دسترسی با خط تیره (با alias — روی هر bash ای کار می‌کند)
alias shop-start='shop_start'
alias shop-stop='shop_stop'
alias shop-run='shop_start'
alias shop-off='shop_stop'
alias shop-halt='shop_down'
alias shop-status='shop_status'
alias shop-open='shop_open'
alias shop-logs='shop_logs'
alias shop-watch='shop_watch'
alias shop-update='shop_update'
alias shop-tunnel='shop_tunnel'
alias shop-help='shop_help'
SHOPRC

chmod +x "$HOME/.config/shop/shop.sh"

# اعتبارسنجی فایل تولیدی — اگر سینتکس خراب باشد نصب «ناموفق» اعلام می‌شود
# (توجه: Termux پوشه /tmp ندارد — از HOME استفاده می‌کنیم)
SHOP_SYNTAX_ERR="$HOME/.shop-syntax-err"
if ! bash -n "$HOME/.config/shop/shop.sh" 2>"$SHOP_SYNTAX_ERR"; then
  echo "❌ فایل تولیدی سینتکس خراب دارد:"
  cat "$SHOP_SYNTAX_ERR"
  rm -f "$SHOP_SYNTAX_ERR"
  exit 1
fi
rm -f "$SHOP_SYNTAX_ERR"
echo "• اعتبارسنجی سینتکس: OK"

# پاکسازی تعریف‌های قدیمی aram از .bashrc (خط‌های تک‌خطی alias/function قدیمی)
for RC in "$HOME/.bashrc" "$HOME/.profile" "$HOME/.bash_profile"; do
  [ -f "$RC" ] || continue
  if grep -qE "(shop-start|shop-stop|shop-do|dev-up|stop-shop|shop-log|shop-where)" "$RC" 2>/dev/null; then
    cp "$RC" "$RC.aram-backup"
    grep -vE "^(alias (shop-start|shop-stop|shop-run|shop-off|shop-halt)=|shop-start|shop-stop|shop-do|dev-up|stop-shop|shop-log|shop-where)" "$RC" > "$RC.tmp"
    if bash -n "$RC.tmp" 2>/dev/null; then
      mv "$RC.tmp" "$RC"
      echo "• پاکسازی تعریف‌های قدیمی از $RC (نسخه پشتیبان: $RC.aram-backup)"
    else
      # پاکسازی .bashrc را خراب می‌کرد — برگردان و فقط هشدار بده
      rm -f "$RC.tmp"
      echo "⚠️ در $RC تعریف قدیمی چندخطی هست — پاک نکردم؛ دستی چک کن: $RC.aram-backup"
    fi
  fi
done

# اتصال به bashrc
touch "$HOME/.bashrc"
if ! grep -q "config/shop/shop.sh" "$HOME/.bashrc" 2>/dev/null; then
  printf '\n# --- aram shop commands ---\n. "$HOME/.config/shop/shop.sh"\n' >> "$HOME/.bashrc"
fi

echo ""
echo "🎉 نسخه ۳ نصب شد! حالا اجرا کن:"
echo ""
echo "   exec bash"
echo "   shop-start"
