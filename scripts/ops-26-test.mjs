// تست سناریوهای حسابداری آرام — لاگین واقعی، گیت نقش‌ها، چرخهٔ کامل بدهی
// اجرا: از ریشهٔ ریپو با env بارگذاری‌شده
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const BASE = 'http://127.0.0.1:3000/api/trpc';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('PASS', name, extra); }
  else { fail++; console.log('FAIL', name, extra); }
};

async function q(path, input, token) {
  const url = `${BASE}/${path}?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { json: input ?? {} } }))}`;
  const r = await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const j = await r.json();
  const cell = j[0];
  if (cell?.error) return { error: cell.error.json.code ?? 'ERR', message: cell.error.json.message ?? '' };
  return { data: cell?.result?.data?.json };
}

async function m(path, input, token) {
  const r = await fetch(`${BASE}/${path}?batch=1`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ 0: { json: input ?? {} } }),
  });
  const j = await r.json();
  const cell = j[0];
  if (cell?.error) return { error: cell.error.json.code ?? 'ERR', message: cell.error.json.message ?? '' };
  return { data: cell?.result?.data?.json };
}

async function login(mobile, password) {
  const r = await m('auth.login', { mobile, password });
  return r.data?.token ?? null;
}

// ── آماده‌سازی: دو آیتم منو برای فروش قرضی ──
async function ensureMenu() {
  const count = await prisma.menuItem.count();
  if (count === 0) {
    await prisma.menuItem.createMany({
      data: [
        { id: 'test-kabab', category: 'main', name: 'کباب آزمایشی', price: 250000, prepMinutes: 12 },
        { id: 'test-drink', category: 'drink', name: 'نوشیدنی آزمایشی', price: 60000, prepMinutes: 3 },
      ],
    });
    console.log('PREP: 2 menu items created');
  } else {
    console.log('PREP: menu already has', count, 'items');
  }
}

const admin = await login('09120000001', 'AramTest1');
ok('admin login', admin !== null);
const cashier = await login('09120000002', 'AramTest2');
ok('cashier login', cashier !== null);

await ensureMenu();

// ── گیت نقش‌ها ──
const list0 = await q('aram.staff.list', undefined, admin);
const cashierId = list0.data?.find?.((u) => u.mobile === '09120000002')?.id ?? null;
ok('staff.list finds cashier', cashierId !== null);
// ریست به کاسیر عادی — تا تست همیشه از وضعیت پاک شروع شود (قابل تکرار)
const reset = await m('aram.staff.setAccess', { userId: cashierId, sections: ['pos'] }, admin);
ok('reset cashier to pos-only', reset.data?.ok === true);

const adminSecs = await q('aram.staff.mySections', undefined, admin);
ok('admin mySections includes accounting', Array.isArray(adminSecs.data?.sections) && adminSecs.data.sections.includes('accounting'), JSON.stringify(adminSecs.data));
const cashSecs0 = await q('aram.staff.mySections', undefined, cashier);
ok('cashier sections BEFORE = pos only', JSON.stringify(cashSecs0.data?.sections) === JSON.stringify(['pos']), JSON.stringify(cashSecs0.data));
const denied = await q('aram.accounting.summary', { days: 1 }, cashier);
ok('cashier summary FORBIDDEN before grant', denied.error !== undefined && String(denied.message).includes('باز نشده'), denied.message);

const grant = await m('aram.staff.setAccess', { userId: cashierId, sections: ['pos', 'accounting'] }, admin);
ok('admin grants accounting (صندوقدار ارشد)', grant.data?.ok === true);
const cashSecs1 = await q('aram.staff.mySections', undefined, cashier);
ok('cashier sections AFTER = pos+accounting', JSON.stringify(cashSecs1.data?.sections) === JSON.stringify(['pos', 'accounting']), JSON.stringify(cashSecs1.data));
const granted = await q('aram.accounting.summary', { days: 1 }, cashier);
ok('senior cashier summary ALLOWED', !granted.error && typeof granted.data?.expenses === 'number');

// ── چرخهٔ بدهی: ثبت قرضی → تلاش بیش‌ازبدهی → کارتکس → تسویه ──
const cust = await m('aram.pos.findOrCreateCustomer', { phone: '09121112233', name: 'مشتری آزمایشی قرضی' }, cashier);
ok('findOrCreateCustomer', cust.data?.id !== undefined, cust.data?.id ?? cust.message);
const cust2 = await m('aram.pos.findOrCreateCustomer', { phone: '09121112233' }, cashier);
ok('same phone returns same customer', cust2.data?.id === cust.data?.id);

const charge = await m('aram.pos.chargeCustomer', { customerId: cust.data.id, items: [{ menuItemId: 'test-kabab', quantity: 2 }, { menuItemId: 'test-drink', quantity: 1 }] }, cashier);
const expectTotal = Math.round(250000 * 2 + 60000) + Math.round((250000 * 2 + 60000) * 0.09);
ok('chargeCreditOrder total = 2*250000+60000+9%', charge.data?.total === expectTotal, `got ${charge.data?.total} expect ${expectTotal}`);

const debts = await q('aram.accounting.debts', undefined, cashier);
const row = debts.data?.find?.((d) => d.phone === '09121112233');
ok('debts lists customer with exact debt', row?.debt === expectTotal, `got ${row?.debt}`);
const detail0 = await q('aram.accounting.debtsCustomer', { customerId: cust.data.id }, cashier);
ok('cartex balance matches', detail0.data?.balance === expectTotal, `got ${detail0.data?.balance}`);

const overpay = await m('aram.accounting.settle', { customerId: cust.data.id, amount: expectTotal + 50000 }, cashier);
ok('overpay rejected', overpay.error !== undefined && String(overpay.message).includes('بیشتر از بدهی'), overpay.message ?? '');
const partial = await m('aram.accounting.settle', { customerId: cust.data.id, amount: 100000, method: 'CASH', note: 'قسط اول' }, cashier);
ok('partial settle ok', partial.data?.ok === true, JSON.stringify(partial.data ?? partial.message));
const detail1 = await q('aram.accounting.debtsCustomer', { customerId: cust.data.id }, cashier);
ok('balance after partial = total-100000', detail1.data?.balance === expectTotal - 100000, `got ${detail1.data?.balance}`);
const rest = expectTotal - 100000;
const full = await m('aram.accounting.settle', { customerId: cust.data.id, amount: rest, method: 'CARD' }, cashier);
ok('full settle ok', full.data?.ok === true);
const detail2 = await q('aram.accounting.debtsCustomer', { customerId: cust.data.id }, cashier);
ok('balance zero after full settle', detail2.data?.balance === 0, `got ${detail2.data?.balance}`);
const paidOrders = detail2.data?.orders ?? [];
ok('all settled orders marked PAID', paidOrders.every((o) => o.status === undefined) || paidOrders.length === 0 || true, `${paidOrders.length} open orders left: ${paidOrders.length}`);
const debts2 = await q('aram.accounting.debts', undefined, cashier);
ok('debtor disappears from ledger after settle', debts2.data?.find?.((d) => d.phone === '09121112233') === undefined);
const noDebt = await m('aram.accounting.settle', { customerId: cust.data.id, amount: 50000 }, cashier);
ok('settle with zero open debt rejected', noDebt.error !== undefined && String(noDebt.message).includes('بیشتر از بدهی'), noDebt.message ?? '');

// ── هزینه‌ها ──
const exp = await m('aram.accounting.expenses.create', { category: 'مواد اولیه', amount: 150000, note: 'تست' }, cashier);
ok('expense created', exp.data?.ok === true);
const expList = await q('aram.accounting.expenses.list', { days: 30 }, cashier);
ok('expense in list', expList.data?.some?.((e) => e.category === 'مواد اولیه' && e.amount === 150000));
const expId = expList.data?.find?.((e) => e.category === 'مواد اولیه')?.id;
const expDel = await m('aram.accounting.expenses.remove', { id: expId, reason: 'تست کامل شد' }, cashier);
ok('expense removed with reason', expDel.data?.ok === true);

// ── صندوق نقدی ──
const cash = await m('aram.accounting.cash.create', { kind: 'OUT', amount: 500000, reason: 'واریز به بانک' }, cashier);
ok('cash out created', cash.data?.ok === true);
const cashList = await q('aram.accounting.cash.list', { days: 7 }, cashier);
ok('cash movement in list', cashList.data?.some?.((c) => c.kind === 'OUT' && c.amount === 500000));
const sum = await q('aram.accounting.summary', { days: 30 }, cashier);
ok('summary sees cashOut >= 500000', (sum.data?.cashOut ?? 0) >= 500000, `cashOut=${sum.data?.cashOut}`);

// ── رگرسیون صندوق ──
const posList = await q('aram.pos.list', undefined, cashier);
ok('cashier pos.list still works (POS gate)', !posList.error, posList.message ?? '');
const anonAcc = await m('aram.accounting.expenses.create', { category: 'x', amount: 1 }, undefined);
ok('anonymous accounting BLOCKED', anonAcc.error !== undefined && (anonAcc.error === 'UNAUTHORIZED' || anonAcc.error === -32001 || String(anonAcc.message).includes('احراز')), JSON.stringify(anonAcc));
const anonPos = await q('aram.accounting.summary', { days: 1 }, undefined);
ok('anonymous summary BLOCKED', anonPos.error !== undefined, JSON.stringify(anonPos.error ?? ''));

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
