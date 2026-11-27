/**
 * لایه داده مدیریت پرسنل — کاملاً سرور‌محور (MANAGE_USERS).
 * روی FORBIDDEN/UNAUTHORIZED وضعیت authorized:false برمی‌گرداند تا
 * صفحه پیام مناسب نشان دهد؛ خطای شبکه هم هرگز صفحه را نمی‌شکند.
 */
import { trpcClient } from '@api';

export interface StaffUser {
  id: string;
  email: string;
  mobile: string | null;
  name: string | null;
  role: string;
  createdAtISO: string;
  lastLoginAtISO: string | null;
  sections: string[];
  sectionsManaged: boolean;
  active: boolean;
}

export interface LoginAuditRow {
  id: string;
  email: string;
  role: string | null;
  ok: boolean;
  reason: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAtISO: string;
}

export type StaffAccess =
  | { authorized: true }
  | { authorized: false; reason: 'NO_SESSION' | 'FORBIDDEN' | 'OFFLINE' };

const ROLE_FA: Record<string, string> = {
  MANAGER: 'مدیر',
  CASHIER: 'صندوقدار',
  WAITER: 'گارسون',
  KITCHEN: 'آشپزخانه',
  SUPPORT: 'پشتیبانی',
  INVENTORY_MANAGER: 'انباردار',
  ADMIN: 'ادمین',
  SUPER_ADMIN: 'مدیر ارشد',
  CUSTOMER: 'مشتری',
};

export function roleFa(role: string): string {
  return ROLE_FA[role] ?? role;
}

export async function listStaff(): Promise<{ access: StaffAccess; users: StaffUser[] }> {
  try {
    const rows = await trpcClient.aram.staff.list.query();
    return {
      access: { authorized: true },
      users: rows.map((u) => ({
        id: u.id,
        email: u.email,
        mobile: u.mobile,
        name: u.name,
        role: u.role,
        createdAtISO: u.createdAt.toISOString(),
        lastLoginAtISO: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
        sections: Array.isArray(u.sections) ? u.sections : [],
        sectionsManaged: u.sectionsManaged === true,
        active: u.active !== false,
      })),
    };
  } catch (error) {
    return { access: mapAccess(error), users: [] };
  }
}

export async function createStaff(input: {
  mobile: string;
  name: string;
  password: string;
  role: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    await trpcClient.aram.staff.create.mutate({
      mobile: input.mobile,
      name: input.name,
      password: input.password,
      role: input.role as 'CASHIER' | 'WAITER' | 'KITCHEN' | 'SUPPORT' | 'INVENTORY_MANAGER' | 'MANAGER' | 'ADMIN' | 'SUPER_ADMIN',
    });
    return { ok: true, message: `${roleFa(input.role)} «${input.name}» ساخته شد — ورود با شمارهٔ ${input.mobile} و رمز انتخابی شما` };
  } catch (error) {
    return { ok: false, message: extractMessage(error) ?? 'ایجاد کاربر ناموفق بود' };
  }
}

export async function resetStaffPassword(userId: string, newPassword: string): Promise<{ ok: boolean; message: string }> {
  try {
    await trpcClient.aram.staff.resetPassword.mutate({ userId, newPassword });
    return { ok: true, message: 'رمز عوض شد — سشن‌های قبلی کاربر باطل شد' };
  } catch (error) {
    return { ok: false, message: extractMessage(error) ?? 'تغییر رمز ناموفق بود' };
  }
}

export async function fetchLoginAudit(onlyFailed: boolean): Promise<{ access: StaffAccess; rows: LoginAuditRow[] }> {
  try {
    const rows = await trpcClient.aram.staff.loginAudit.query({ onlyFailed, limit: 80 });
    return {
      access: { authorized: true },
      rows: rows.map((r) => ({
        id: r.id,
        email: r.email,
        role: r.role,
        ok: r.ok,
        reason: r.reason,
        ip: r.ip,
        userAgent: r.userAgent,
        createdAtISO: r.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    return { access: mapAccess(error), rows: [] };
  }
}

function mapAccess(error: unknown): StaffAccess {
  const code = extractCode(error);
  if (code === 'UNAUTHORIZED') return { authorized: false, reason: 'NO_SESSION' };
  if (code === 'FORBIDDEN') return { authorized: false, reason: 'FORBIDDEN' };
  return { authorized: false, reason: 'OFFLINE' };
}

function extractCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const data = (error as { data?: { code?: unknown } }).data;
    if (typeof data?.code === 'string') return data.code;
  }
  return null;
}

function extractMessage(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const data = (error as { data?: { message?: unknown } }).data;
    if (typeof data?.message === 'string') return data.message;
  }
  return null;
}

// ── دسترسی بخش‌های تخصصی + قفل حساب + نظارت فعالیت ──

export const SECTION_LABELS: Record<string, string> = {
  kitchen: 'آشپزخانه',
  pos: 'صندوق',
  inventory: 'انبار',
  accounting: 'حسابداری (صندوقدار ارشد)',
};

/** دسترسی پیش‌فرض هر نقش — وقتی مدیر برای آن نفر تنظیم صریح نکرده باشد */
export const ROLE_DEFAULT_SECTIONS: Record<string, string[]> = {
  ADMIN: ['kitchen', 'pos', 'inventory', 'accounting'],
  SUPER_ADMIN: ['kitchen', 'pos', 'inventory', 'accounting'],
  MANAGER: ['kitchen', 'pos', 'inventory', 'accounting'],
  KITCHEN: ['kitchen'],
  CASHIER: ['pos'],
  INVENTORY_MANAGER: ['inventory'],
  WAITER: [],
  SUPPORT: [],
};

export function effectiveSections(u: { role: string; sections: string[]; sectionsManaged: boolean }): string[] {
  if (!u.sectionsManaged) return ROLE_DEFAULT_SECTIONS[u.role] ?? [];
  return u.sections;
}

export async function setStaffAccess(userId: string, sections: string[]): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await trpcClient.aram.staff.setAccess.mutate({
      userId,
      sections: sections as Array<'kitchen' | 'pos' | 'inventory' | 'accounting'>,
    });
    return { ok: res.ok === true, message: 'دسترسی‌ها ذخیره شد — از ورود بعدی اعمال می‌شود' };
  } catch (error) {
    return { ok: false, message: extractMessage(error) ?? 'ذخیره دسترسی ناموفق بود' };
  }
}

export async function setStaffActive(userId: string, active: boolean): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await trpcClient.aram.staff.setActive.mutate({ userId, active });
    return {
      ok: res.ok === true,
      message: active ? 'حساب بازگشایی شد' : 'حساب قفل شد — سشن‌های کاربر باطل شد',
    };
  } catch (error) {
    return { ok: false, message: extractMessage(error) ?? 'تغییر وضعیت حساب ناموفق بود' };
  }
}

export interface StaffActivity {
  counts: { payments: number; discounts: number; kitchenMoves: number; logins: number };
  lastLoginISO: string | null;
  recent: Array<{ id: string; reason: string; severity: string; createdAtISO: string }>;
}

export async function fetchStaffActivity(userId: string): Promise<{ ok: boolean; data?: StaffActivity; message?: string }> {
  try {
    const r = await trpcClient.aram.staff.activity.query({ userId });
    return {
      ok: true,
      data: {
        counts: r.counts,
        lastLoginISO: r.lastLoginISO,
        recent: r.recent.map((row) => ({
          id: row.id,
          reason: row.reason,
          severity: row.severity,
          createdAtISO: row.createdAtISO,
        })),
      },
    };
  } catch (error) {
    return { ok: false, message: extractMessage(error) ?? 'دریافت فعالیت ناموفق بود' };
  }
}

// ── ویرایش اطلاعات، حذف کاربر، فهرست مشتریان ──

export async function updateStaff(input: {
  userId: string;
  name?: string;
  mobile?: string;
}): Promise<{ ok: boolean; message: string }> {
  try {
    await trpcClient.aram.staff.update.mutate(input);
    return { ok: true, message: 'اطلاعات کاربر به‌روز شد' };
  } catch (error) {
    return { ok: false, message: extractMessage(error) ?? 'به‌روزرسانی ناموفق بود' };
  }
}

export async function removeStaff(userId: string): Promise<{ ok: boolean; message: string }> {
  try {
    await trpcClient.aram.staff.remove.mutate({ userId });
    return { ok: true, message: 'کاربر حذف شد — ورود او برای همیشه بسته شد؛ سابقهٔ سفارش‌ها و لاگ‌ها می‌ماند' };
  } catch (error) {
    return { ok: false, message: extractMessage(error) ?? 'حذف ناموفق بود' };
  }
}

export interface CustomerUser {
  id: string;
  name: string | null;
  mobile: string | null;
  email: string;
  joinedISO: string;
}

export async function listCustomers(): Promise<{ access: StaffAccess; users: CustomerUser[] }> {
  try {
    const rows = await trpcClient.aram.staff.customers.query();
    return {
      access: { authorized: true },
      users: rows.map((u) => ({
        id: u.id,
        name: u.name,
        mobile: u.mobile,
        email: u.email,
        joinedISO: u.createdAt,
      })),
    };
  } catch (error) {
    return { access: mapAccess(error), users: [] };
  }
}
