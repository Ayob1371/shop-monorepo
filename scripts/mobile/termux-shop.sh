#!/data/data/com.termux/files/usr/bin/bash
# =====================================================================
# رستوران آرام — نصب دستورهای shop-* روی ترموکس (کنترل کداسپیس از گوشی)
#
# نصب (یک بار داخل ترموکس اجرا شود):
#   gh api repos/Ayob1371/shop-monorepo/contents/scripts/mobile/termux-shop.sh \
#     --jq .content | base64 -d | bash
#
# بعد از نصب:   source ~/.bashrc   و بعد فقط:   shop-start
# =====================================================================
set -e
CS_NAME="special-enigma-v6qg464xxj4ghpq64"

command -v gh >/dev/null 2>&1 || {
  echo "❌ gh نصب نیست. اول این را بزن:"
  echo "   pkg install gh -y && gh auth login"
  exit 1
}

mkdir -p "$HOME/.config/shop"

cat > "$HOME/.config/shop/shop.sh" << 'SHOPRC'
# --- دستورهای رستوران آرام (فایل تولیدی — دستی ویرایش نکنید) ---
SHOP_CS="__CS_NAME__"
SHOP_URL="http://127.0.0.1:3000"

shop_r() { gh cs ssh -c "$SHOP_CS" -- "$@" 2>/dev/null; }

_shop_open_browser() {
  if command -v termux-open-url >/dev/null 2>&1; then
    termux-open-url "$SHOP_URL"
  elif command -v termux-open >/dev/null 2>&1; then
    termux-open "$SHOP_URL"
  else
    echo "   🌐 مرورگر را باز کن: $SHOP_URL"
  fi
}

shop-tunnel() {
  command -v pkill >/dev/null 2>&1 && pkill -f "cs ports forward" 2>/dev/null
  if command -v tmux >/dev/null 2>&1; then
    tmux kill-session -t shoptun 2>/dev/null
    tmux new-session -d -s shoptun "gh cs ports forward -c $SHOP_CS 3000:3000 > $HOME/.shop-tunnel.log 2>&1"
  else
    (nohup gh cs ports forward -c "$SHOP_CS" 3000:3000 > "$HOME/.shop-tunnel.log" 2>&1 &)
  fi
  sleep 6
  if curl -s -o /dev/null --max-time 12 "$SHOP_URL"; then
    echo "   • تونل فعال ✅"
  else
    echo "   • تونل هنوز وصل نشده — ۱۰ ثانیه دیگر shop-status بزن"
  fi
}

shop-start() {
  command -v gh >/dev/null 2>&1 || { echo "❌ gh نصب نیست: pkg install gh -y"; return 1; }
  command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock
  echo "🌙 [1/4] بیدارکردن کداسپیس..."
  gh cs start -c "$SHOP_CS" >/dev/null 2>&1 || true
  echo "🚀 [2/4] روشن‌کردن سرور آرام (اگر خاموش باشد)..."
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
  shop-tunnel
  echo ""
  echo "✅ سایت آماده است:  $SHOP_URL"
  _shop_open_browser
}

shop-stop() {
  echo "🔌 قطع تونل..."
  command -v pkill >/dev/null 2>&1 && pkill -f "cs ports forward" 2>/dev/null
  command -v tmux >/dev/null 2>&1 && tmux kill-session -t shoptun 2>/dev/null
  echo "🛑 خاموش‌کردن سرور روی کداسپیس..."
  shop_r "bash /workspaces/shop-monorepo/scripts/mobile/aram-ctl.sh stop"
  echo "✅ همه‌چیز خاموش شد. (روشن‌کردن: shop-start)"
}

shop-down() {
  shop-stop
  echo "🌑 خاموش‌کردن کامل کداسپیس (صرفه‌جویی در ساعت‌های کداسپیس)..."
  gh cs stop -c "$SHOP_CS" >/dev/null 2>&1 && echo "   • کداسپیس هم خاموش شد"
  echo "✅ تمام. دفعه بعد فقط: shop-start"
}

shop-status() {
  echo "📡 کداسپیس:"
  gh cs list 2>/dev/null | sed 's/^/   /' | head -4
  local code
  code=$(shop_r "curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:3000/" | tail -1)
  if [ "$code" = "200" ]; then
    echo "🖥  سرور آرام: HTTP 200 ✅"
  else
    echo "🖥  سرور آرام: HTTP ${code:---} ❌  (بزن: shop-start)"
  fi
  if curl -s -o /dev/null --max-time 8 "$SHOP_URL"; then
    echo "🔗 تونل گوشی: فعال ✅  →  $SHOP_URL"
  else
    echo "🔗 تونل گوشی: خاموش ❌  (بزن: shop-start)"
  fi
}

shop-open() {
  if curl -s -o /dev/null --max-time 8 "$SHOP_URL"; then
    _shop_open_browser
  else
    echo "⚠️ تونل/سرور خاموش است — اول shop-start بزن"
  fi
}

shop-logs()  { shop_r "tail -n 40 /tmp/aram-web.log 2>/dev/null"; }
shop-watch() { shop_r "tail -n 15 /tmp/aram-watchdog.log 2>/dev/null; tail -n 10 /tmp/aram-boot.log 2>/dev/null"; }
shop-update() {
  echo "⬆️  آپدیت سرور به آخرین نسخه گیت‌هاب..."
  shop_r "cd /workspaces/shop-monorepo && bash scripts/mobile/aram-ctl.sh update"
  echo "✅ آپدیت شد"
}

shop-help() {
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

alias shop-run='shop-start'
alias shop-off='shop-stop'
alias shop-halt='shop-down'
SHOPRC

sed -i "s/__CS_NAME__/$CS_NAME/" "$HOME/.config/shop/shop.sh"
chmod +x "$HOME/.config/shop/shop.sh"

# اتصال به bashrc ترموکس
touch "$HOME/.bashrc"
if ! grep -q "config/shop/shop.sh" "$HOME/.bashrc" 2>/dev/null; then
  printf '\n# --- aram shop commands ---\n. "$HOME/.config/shop/shop.sh"\n' >> "$HOME/.bashrc"
fi

echo ""
echo "🎉 نصب کامل شد! حالا اجرا کن:"
echo ""
echo "   source ~/.bashrc"
echo "   shop-start"
echo ""
echo "   💡 بعد از این هر بار فقط: shop-start  (و خاموشی: shop-stop)"
echo "   💡 اولین بار gh ممکنه برای SSH کلید بسازه — Enter بزن"
echo "   💡 راهنمای همیشگی: shop-help"
