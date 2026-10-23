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
    return { ok: true, message: `${roleFa(input.role)} جدید اضافه شد — با شماره موبایل و رمز وارد می‌شود` };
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
