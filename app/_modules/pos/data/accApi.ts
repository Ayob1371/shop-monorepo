'use client';

/**
 * لایه دادهٔ حسابداری صندوق — trpcClient.aram.accounting + staff.mySections.
 * الگوی خطا مثل staffApi: هیچ خطای شبکه/دسترسی صفحه را نمی‌شکند؛
 * خروجی null یا {ok:false} معنیِ «این لحظه در دسترس نیست» است.
 */
import { trpcClient } from '@api';

export interface AccStatusRow {
  count: number;
  total: number;
  paid: number;
}

export interface AccSummaryData {
  days: number;
  orders: Record<string, AccStatusRow>;
  expenses: number;
  cashIn: number;
  cashOut: number;
  settlements: number;
}

export interface DebtRow {
  id: string;
  name: string;
  phone: string;
  debt: number;
  ordersCount: number;
  oldestISO: string;
}

export interface DebtDetail {
  customer: { id: string; name: string; phone: string };
  orders: Array<{
    id: string;
    total: number;
    paid: number;
    remain: number;
    status: string;
    createdAtISO: string;
  }>;
  payments: Array<{
    id: string;
    amount: number;
    method: string;
    note: string;
    createdAtISO: string;
  }>;
  balance: number;
}

export interface ExpenseRow {
  id: string;
  category: string;
  amount: number;
  note: string;
  createdAtISO: string;
}

export interface CashRow {
  id: string;
  kind: 'IN' | 'OUT';
  amount: number;
  reason: string;
  createdAtISO: string;
}

export interface MenuItemLite {
  id: string;
  nameFa: string;
  nameEn: string;
  price: number;
}

function codeOf(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const data = (error as { data?: { code?: unknown } }).data;
    if (typeof data?.code === 'string') return data.code;
  }
  return null;
}

function messageOf(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const data = (error as { data?: { message?: unknown } }).data;
    if (typeof data?.message === 'string') return data.message;
  }
  return null;
}

function forbid(error: unknown): string {
  const code = codeOf(error);
  if (code === 'UNAUTHORIZED') return 'اول وارد شوید';
  if (code === 'FORBIDDEN') return 'دسترسی حسابداری برای شما باز نیست — از مدیر بخواهید دسترسی را باز کند';
  return messageOf(error) ?? 'ارتباط با سرور برقرار نشد';
}

/** بخش‌های مؤثر کاربر جاری — هر بار ورود/رفرش از سرور پرسیده می‌شود */
export async function fetchMySections(): Promise<string[]> {
  try {
    const r = await trpcClient.aram.staff.mySections.query();
    return Array.isArray(r.sections) ? (r.sections as string[]) : [];
  } catch {
    return [];
  }
}

export async function fetchAccSummary(days: number): Promise<AccSummaryData | null> {
  try {
    return await trpcClient.aram.accounting.summary.query({ days });
  } catch {
    return null;
  }
}

export async function fetchDebts(): Promise<DebtRow[] | null> {
  try {
    return (await trpcClient.aram.accounting.debts.query()) as DebtRow[];
  } catch {
    return null;
  }
}

export async function fetchDebtDetail(customerId: string): Promise<DebtDetail | null> {
  try {
    return await trpcClient.aram.accounting.debtsCustomer.query({ customerId });
  } catch {
    return null;
  }
}

export async function settleDebt(input: {
  customerId: string;
  amount: number;
  method: 'CASH' | 'CARD';
  note?: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await trpcClient.aram.accounting.settle.mutate(input);
    return {
      ok: r.ok === true,
      message: r.ok === true ? `${input.amount.toLocaleString('fa-IR')} تومان از بدهی ثبت شد` : 'ثبت پرداخت ناموفق بود',
    };
  } catch (error) {
    return { ok: false, message: forbid(error) };
  }
}

export async function findOrCreateCustomer(input: {
  phone: string;
  name?: string;
}): Promise<{ ok: boolean; id?: string; name?: string; message: string }> {
  try {
    const r = await trpcClient.aram.pos.findOrCreateCustomer.mutate(input);
    return { ok: true, id: r.id, name: r.name, message: 'مشتری آماده است' };
  } catch (error) {
    return { ok: false, message: forbid(error) };
  }
}

export async function chargeCreditOrder(input: {
  customerId: string;
  items: Array<{ menuItemId: string; quantity: number }>;
}): Promise<{ ok: boolean; total?: number; customerName?: string; message: string }> {
  try {
    const r = await trpcClient.aram.pos.chargeCustomer.mutate(input);
    return {
      ok: true,
      total: r.total,
      customerName: r.customerName,
      message: `فروش اعتباری برای «${r.customerName}» ثبت شد — ${r.total.toLocaleString('fa-IR')} تومان`,
    };
  } catch (error) {
    return { ok: false, message: forbid(error) };
  }
}

export async function fetchMenu(): Promise<MenuItemLite[]> {
  try {
    const items = await trpcClient.aram.menu.list.query();
    return (items as Array<{ id: string; nameFa: string; nameEn: string; price: number }>).map((i) => ({
      id: i.id,
      nameFa: i.nameFa,
      nameEn: i.nameEn,
      price: i.price,
    }));
  } catch {
    return [];
  }
}

export async function listExpenses(days: number): Promise<ExpenseRow[] | null> {
  try {
    return (await trpcClient.aram.accounting.expenses.list.query({ days })) as ExpenseRow[];
  } catch {
    return null;
  }
}

export async function createExpense(input: {
  category: string;
  amount: number;
  note?: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    await trpcClient.aram.accounting.expenses.create.mutate(input);
    return { ok: true, message: 'هزینه ثبت شد' };
  } catch (error) {
    return { ok: false, message: forbid(error) };
  }
}

export async function removeExpense(id: string, reason: string): Promise<{ ok: boolean; message: string }> {
  try {
    await trpcClient.aram.accounting.expenses.remove.mutate({ id, reason });
    return { ok: true, message: 'هزینه حذف شد — در لاگ حسابرسی ثبت ماند' };
  } catch (error) {
    return { ok: false, message: forbid(error) };
  }
}

export async function listCash(days: number): Promise<CashRow[] | null> {
  try {
    return (await trpcClient.aram.accounting.cash.list.query({ days })) as CashRow[];
  } catch {
    return null;
  }
}

export async function createCashMovement(input: {
  kind: 'IN' | 'OUT';
  amount: number;
  reason: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    await trpcClient.aram.accounting.cash.create.mutate(input);
    return { ok: true, message: input.kind === 'IN' ? 'ورود نقدی ثبت شد' : 'خروج نقدی ثبت شد' };
  } catch (error) {
    return { ok: false, message: forbid(error) };
  }
}
