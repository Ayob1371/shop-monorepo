// e2e-users.mts — تست API ویرایش/حذف کاربر + لاگین با شمارهٔ ویرایش‌شده
const BASE = 'http://127.0.0.1:3000/api/trpc';
const ADMIN = { mobile: '09045079825', password: 'Aram@1404' };
const KAVEH_ID = '5f8aaec0-7927-43f8-8737-47940d2cb60a';

function url(proc: string, input: unknown) {
  return `${BASE}/${proc}?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { json: input } }))}`;
}
async function call(proc: string, input: unknown, method: 'GET' | 'POST', token?: string) {
  const u = method === 'GET' ? url(proc, input) : `${BASE}/${proc}?batch=1`;
  const res = await fetch(u, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: method === 'POST' ? JSON.stringify({ 0: { json: input } }) : undefined,
  });
  const json = (await res.json()) as { 0?: { result?: { data: { json: unknown } }; error?: { json: { message: string; data?: { code: string } } } } };
  const part = json['0'];
  return { status: res.status, ok: !!part?.result, data: part?.result?.data?.json, err: part?.error?.json };
}

const admin = await call('auth.login', ADMIN, 'POST');
const token = (admin.data as { token?: string } | undefined)?.token;
console.log('ADMIN_LOGIN:', admin.ok ? 'OK' : JSON.stringify(admin.err));
if (!token) process.exit(1);

// 1) رمز کاوه را ریست می‌کنیم تا بتوانیم لاگین تست کنیم
const reset = await call('aram.staff.resetPassword', { userId: KAVEH_ID, newPassword: 'Kaveh@1404' }, 'POST', token);
console.log('RESET:', reset.ok ? 'OK' : JSON.stringify(reset.err));

// 2) لاگین کاوه با شمارهٔ فعلی (09017770189) و رمز تازه
const login1 = await call('auth.login', { mobile: '09017770189', password: 'Kaveh@1404' }, 'POST');
console.log('KAVEH_LOGIN_BEFORE_EDIT:', login1.ok ? 'OK' : JSON.stringify(login1.err));

// 3) ویرایش شمارهٔ کاوه → 09177701894 (همان که مدیر موقع ورود می‌زد)
const upd = await call('aram.staff.update', { userId: KAVEH_ID, mobile: '09177701894' }, 'POST', token);
console.log('UPDATE_MOBILE:', upd.ok ? 'OK → ' + JSON.stringify(upd.data) : JSON.stringify(upd.err));

// 4) لاگین با شمارهٔ جدید
const login2 = await call('auth.login', { mobile: '09177701894', password: 'Kaveh@1404' }, 'POST');
console.log('KAVEH_LOGIN_AFTER_EDIT:', login2.ok ? 'OK' : JSON.stringify(login2.err));

// 5) لاگین با شمارهٔ قدیم باید ناموفق باشد (کاربر با شمارهٔ قدیم دیگر وجود ندارد)
const login3 = await call('auth.login', { mobile: '09017770189', password: 'Kaveh@1404' }, 'POST');
console.log('OLD_MOBILE_LOGIN (expect fail):', login3.ok ? 'UNEXPECTED-OK' : 'BLOCKED ✓');

// 6) لیست مشتریان
const cust = await call('aram.staff.customers', {}, 'GET', token);
console.log('CUSTOMERS:', JSON.stringify(cust.data));

// 7) گاردها: حذف خودت
const selfDel = await call('aram.staff.remove', { userId: 'f4bb8799-ea92-41c9-bf90-d94adf1c6a9d' }, 'POST', token);
console.log('SELF_DELETE (expect err):', selfDel.ok ? 'UNEXPECTED-OK' : (selfDel.err as { message: string })?.message);

// 8) حذف آخرین مدیر: ادمین تنها مدیر است؟ ابتدا ببینم چند مدیر فعال هست — تلاش حذف ادمین با ادمین = خودش → گارد ۷ بالا؛ با ساخت کاربر MANAGER موقت تست آخرین‌مدیر
const mk = await call('aram.staff.create', { mobile: '09391110001', name: 'مدیر موقت تست', password: 'Temp@1404', role: 'MANAGER' }, 'POST', token);
console.log('CREATE_TEMP_MANAGER:', mk.ok ? 'OK' : JSON.stringify(mdl(mk)));
function mdl(x: { err?: unknown }) { return x.err; }
const tempId = (mk.data as { id?: string } | undefined)?.id;
if (tempId) {
  const delMgr = await call('aram.staff.remove', { userId: tempId }, 'POST', token);
  console.log('DELETE_TEMP_MANAGER:', delMgr.ok ? 'OK ✓' : JSON.stringify(delMgr.err));
  const loginTemp = await call('auth.login', { mobile: '09391110001', password: 'Temp@1404' }, 'POST');
  console.log('TEMP_LOGIN_AFTER_DELETE (expect fail):', loginTemp.ok ? 'UNEXPECTED-OK' : 'BLOCKED ✓');
}

// 9) حذف کاربر تستی قدیمی (رضا آشپز تست 09123400001)
const list = await call('aram.staff.list', {}, 'GET', token);
const rows = (list.data as Array<{ id: string; mobile: string | null; name: string | null }>) ?? [];
const oldTest = rows.find((u) => u.mobile === '09123400001');
if (oldTest) {
  const del = await call('aram.staff.remove', { userId: oldTest.id }, 'POST', token);
  console.log('DELETE_OLD_TEST_STAFF:', del.ok ? 'OK ✓' : JSON.stringify(del.err));
} else {
  console.log('DELETE_OLD_TEST_STAFF: (not present)');
}
console.log('STAFF_LEFT:', JSON.stringify(rows.map((u) => `${u.name}/${u.mobile}`)));
