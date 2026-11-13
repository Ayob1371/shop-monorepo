// diag-login-flow.mts — تست لاگین کاوه از سطح API
const BASE = 'http://127.0.0.1:3000/api/trpc';
const KAVEH = '09017770189';
const KAVEH_ID = '5f8aaec0-7927-43f8-8737-47940d2cb60a';

function url(proc: string, input: unknown) {
  return `${BASE}/${proc}?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { json: input } }))}`;
}
function bodyOf(input: unknown) {
  return JSON.stringify({ 0: { json: input } });
}
async function call(proc: string, input: unknown, method = 'GET', token?: string) {
  const res = await fetch(url(proc, method === 'GET' ? input : undefined), {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: method === 'POST' ? bodyOf(input) : undefined,
  });
  const json = (await res.json()) as { 0?: { result?: { data: { json: unknown } }; error?: { json: { message: string; code: number } } } };
  const part = json['0'];
  return { status: res.status, ok: !!part?.result, data: part?.result?.data?.json, err: part?.error?.json };
}

// 1) لاگین با رمز اشتباه — پیام دقیق خطا
const wrong = await call('auth.login', { mobile: KAVEH, password: 'WrongPass123' }, 'POST');
console.log('WRONG_PASS:', JSON.stringify(wrong));

// 2) لاگین موبایل نایافتنی — پیام خطا برای کاربر ناموجود
const noUser = await call('auth.login', { mobile: '09350000000', password: 'Whatever1' }, 'POST');
console.log('NO_USER:', JSON.stringify(noUser));

// 3) لاگین ادمین برای ریست رمز کاوه
const admin = await call('auth.login', { mobile: '09045079825', password: 'Aram@1404' }, 'POST');
const token = (admin.data as { token?: string } | undefined)?.token;
console.log('ADMIN_LOGIN:', admin.ok ? 'OK' : JSON.stringify(admin.err));

// 4) ریست رمز کاوه به Kaveh@1404
if (token) {
  const reset = await call('staff.resetPassword', { userId: KAVEH_ID, password: 'Kaveh@1404' }, 'POST', token);
  console.log('RESET:', JSON.stringify(reset).slice(0, 200));
}

// 5) لاگین کاوه با رمز جدید
const kaveh = await call('auth.login', { mobile: KAVEH, password: 'Kaveh@1404' }, 'POST');
console.log('KAVEH_LOGIN:', kaveh.ok ? `OK role=${JSON.stringify((kaveh.data as { user?: { role?: string } }).user?.role)}` : JSON.stringify(kaveh.err));
