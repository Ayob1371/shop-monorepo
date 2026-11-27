// selftest.cjs — تست کامل موتور محلی بدون الکترون (روی ماشین تست اجرا می‌شود)
// اجرا: node engine/selftest.cjs --resources <dir> --data <dir>
const path = require('path');
const { Engine, DEFAULT_ADMIN } = require('./engine.cjs');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : def;
}

const resourcesDir = arg('resources');
const dataDir = arg('data', '/tmp/aram-selftest-' + Date.now());
const port = parseInt(arg('port', '3742'), 10);
const pgPort = parseInt(arg('pg-port', '3743'), 10);
const modulesDir = arg('modules', path.join(path.dirname(resourcesDir || '.'), 'engine-node-modules'));

if (!resourcesDir) {
  console.error('مقدار --resources لازم است');
  process.exit(2);
}

const results = [];
const check = (name, ok, extra) => {
  results.push({ name, ok, extra });
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
};

async function http(url, opts = {}) {
  const res = await fetch(url, { redirect: 'manual', ...opts });
  const text = await res.text();
  return { status: res.status, text };
}

(async () => {
  const engine = new Engine({ resourcesDir, modulesDir, dataDir, port, pgPort });
  let exitCode = 0;
  try {
    await engine.start();
    const base = `http://127.0.0.1:${port}`;

    const login = await http(base + '/login');
    check('GET /login', login.status >= 200 && login.status < 400, 'HTTP ' + login.status);

    const home = await http(base + '/');
    check('GET /', home.status >= 200 && home.status < 400, 'HTTP ' + home.status);

    const loginApi = await http(base + '/api/trpc/auth.login?batch=1', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 0: { json: { mobile: DEFAULT_ADMIN.mobile, password: DEFAULT_ADMIN.password } } }),
    });
    let token = null;
    try { token = JSON.parse(loginApi.text)?.[0]?.result?.data?.json?.token || null; } catch (_) {}
    check('auth.login (مدیر محلی)', loginApi.status === 200 && !!token, token ? 'token OK' : 'بدون توکن — ' + loginApi.status);

    const menu = await http(base + '/api/trpc/aram.menu.list?batch=1');
    let menuOk = false;
    try { menuOk = menu.status === 200 && Array.isArray(JSON.parse(menu.text)?.[0]?.result?.data?.json); } catch (_) {}
    check('aram.menu.list', menuOk, 'HTTP ' + menu.status);

    // تست لاگین صندوقدار نباید وجود داشته باشد (فقط مدیر در نصب تازه) — بررسی عدم لغزش
    const bad = await http(base + '/api/trpc/auth.login?batch=1', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 0: { json: { mobile: DEFAULT_ADMIN.mobile, password: 'wrong' } } }),
    });
    let badOk = false;
    try {
      const j = JSON.parse(bad.text);
      const data = j?.[0]?.result?.data?.json;
      badOk = !data?.token;
    } catch (_) {}
    check('رمز نادرست رد می‌شود', badOk, 'HTTP ' + bad.status);
  } catch (err) {
    check('راه‌اندازی موتور', false, String(err && err.message || err));
  } finally {
    try { await engine.stop(); } catch (_) {}
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nSELFTEST: ${passed}/${results.length} PASS`);
  if (passed !== results.length) exitCode = 1;
  process.exit(exitCode);
})();
