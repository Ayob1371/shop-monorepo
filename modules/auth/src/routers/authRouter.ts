// ==========================================================
// ROUTER: Authentication & RBAC Endpoints
// ==========================================================
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { publicProcedure, protectedProcedure, authedProcedure } from './trpc';
import { AuthService } from '../services/AuthService';
import { signToken } from '@shop/core';
import { Permission } from '../domain/permissions';
import { mapAuthErrorToTRPC } from '../domain/errors';
import { RBACService } from '../services/RBACService';
import { SESSION_EXPIRY_MS, IMPERSONATION_EXPIRY_MS } from '../domain/constants';
import { randomUUID } from 'node:crypto';
import { prisma } from '@shop/database';
import { parseWarehouseIds } from '../domain/warehouseScope';

/** موبایل ایران: ۱۱ رقم، با ۰۹ شروع می‌شود — ارقام فارسی/عربی خودکار لاتین می‌شوند. */
export const MOBILE_REGEX = /^09\d{9}$/;
export function toEnDigits(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}
export function normalizeMobile(raw: string): string {
  return toEnDigits(raw).replace(/\D/g, '').replace(/^98(?=9\d{9}$)/, '0').replace(/^9(?=\d{9}$)/, '0');
}

/** نشست + توکن برای هر دو مسیر login/register — یک قرارداد، یک شکل پاسخ. */
async function startSession(user: { id: string; role: string; warehouseIds: string[]; tokenVersion: number }) {
  const expiresAt = new Date(Date.now() + SESSION_EXPIRY_MS);
  const session = await prisma.session.create({ data: { userId: user.id, token: randomUUID(), expiresAt } });
  return signToken({
    userId: user.id,
    sessionId: session.id,
    role: user.role,
    warehouseIds: parseWarehouseIds(user.warehouseIds),
    tokenVersion: user.tokenVersion,
  }, expiresAt);
}

/** محدودساز نرمِ درون‌حافظه‌ای — دفاع اولیه در برابر جستجوی فراگیر رمز و ثبت‌نام انبوه
 * (per-process است و با ری‌استارت سرور پاک می‌شود؛ برای مقیاس واقعی Redis لازم است). */
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 5;
const REGISTER_MAX = 5;
const authBuckets = new Map<string, { count: number; resetAt: number }>();

function authBucketExpired(key: string): boolean {
  const cur = authBuckets.get(key);
  return cur === undefined || cur.resetAt < Date.now();
}

/** true یعنی سقف پر شده و باید درخواست رد شود؛ در پایان پنجره شمارنده صفر می‌شود. */
function authLimitReached(key: string, max: number): boolean {
  if (authBucketExpired(key)) authBuckets.set(key, { count: 0, resetAt: Date.now() + AUTH_WINDOW_MS });
  return (authBuckets.get(key) as { count: number; resetAt: number }).count >= max;
}

function authBucketHit(key: string): void {
  const cur = authBuckets.get(key);
  if (cur) cur.count += 1;
}

function authBucketClear(key: string): void {
  authBuckets.delete(key);
}

// پاک‌سازی دوره‌ای برای جلوگیری از رشد بی‌حد نقشه
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of authBuckets) if (v.resetAt < now) authBuckets.delete(k);
}, 60 * 60 * 1000).unref?.();

export const authRouter = {
  login: publicProcedure
    .input(z.object({ mobile: z.string().min(4), password: z.string().min(4) }))
    .mutation(async ({ input, ctx }) => {
      const mobile = normalizeMobile(input.mobile);
      // لاگ ورود — هر تلاش (موفق/ناموفق) ثبت می‌شود؛ خطای لاگ هرگز login را نمی‌شکند
      const audit = (ok: boolean, userId?: string, role?: string, reason?: string) =>
        prisma.loginAudit
          .create({
            data: {
              email: mobile,
              userId,
              role,
              ok,
              reason,
              ip: ctx.reqInfo?.ip ?? null,
              userAgent: ctx.reqInfo?.userAgent ?? null,
            },
          })
          .catch(() => null);
      const failKeyStr = `login|${mobile}|${ctx.reqInfo?.ip ?? 'noip'}`;
      try {
        if (authLimitReached(failKeyStr, LOGIN_MAX_FAILS)) {
          throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'تلاش‌های ناموفق زیاد بود — ۱۵ دقیقه دیگر دوباره امتحان کنید' });
        }
        if (!MOBILE_REGEX.test(mobile)) throw new Error('فرمت شماره موبایل درست نیست (۰۹…)');
        const user = await AuthService.validateUser(mobile, input.password);
        const jwt = await startSession(user);
        audit(true, user.id, user.role);
        authBucketClear(failKeyStr);
        return { token: jwt, user: { id: user.id, email: user.email, mobile: user.mobile, role: user.role, warehouseIds: parseWarehouseIds(user.warehouseIds) } };
      } catch (e) {
        if (!(e instanceof TRPCError)) authBucketHit(failKeyStr);
        audit(false, undefined, undefined, e instanceof Error ? e.message.slice(0, 120) : 'UNKNOWN');
        if (e instanceof TRPCError) throw e;
        throw mapAuthErrorToTRPC(e);
      }
    }),

  /** ثبت‌نام مشتری — همان مسیر باشگاه مشتریان؛ یوزرنیم = شماره موبایل. */
  register: publicProcedure
    .input(
      z.object({
        name: z.string().min(2, 'نام حداقل ۲ نویسه').max(60, 'نام حداکثر ۶۰ نویسه'),
        mobile: z.string().min(4),
        password: z.string().min(8, 'رمز حداقل ۸ نویسه'),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const mobile = normalizeMobile(input.mobile);
      const regKey = `register|${ctx.reqInfo?.ip ?? 'noip'}`;
      if (authLimitReached(regKey, REGISTER_MAX)) {
        throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'تلاش‌های ثبت‌نام زیاد بود — کمی بعد دوباره امتحان کنید' });
      }
      authBucketHit(regKey);
      if (!MOBILE_REGEX.test(mobile)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'شماره موبایل معتبر نیست — باید با ۰۹ شروع شود و ۱۱ رقم باشد' });
      }
      const taken = await prisma.user.findUnique({ where: { mobile } });
      if (taken) {
        throw new TRPCError({ code: 'CONFLICT', message: 'این شماره قبلاً ثبت شده — وارد شوید' });
      }
      const user = await prisma.user.create({
        data: {
          email: `${mobile}@mobile.aram.local`,
          mobile,
          name: input.name.trim(),
          role: 'CUSTOMER',
          passwordHash: await AuthService.hashPassword(input.password),
        },
      });
      prisma.loginAudit
        .create({
          data: {
            email: mobile,
            userId: user.id,
            role: user.role,
            ok: true,
            reason: 'REGISTER',
            ip: ctx.reqInfo?.ip ?? null,
            userAgent: ctx.reqInfo?.userAgent ?? null,
          },
        })
        .catch(() => null);
      const jwt = await startSession(user);
      return { token: jwt, user: { id: user.id, email: user.email, mobile: user.mobile, role: user.role, warehouseIds: parseWarehouseIds(user.warehouseIds) } };
    }),

  /** تغییر رمز توسط خود کاربر — در پنل هر نقش همین کار انجام می‌شود. */
  changePassword: authedProcedure
    .input(z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8, 'رمز جدید حداقل ۸ نویسه') }))
    .mutation(async ({ input, ctx }) => {
      const user = await prisma.user.findUnique({ where: { id: ctx.user!.id } });
      if (!user) throw new TRPCError({ code: 'UNAUTHORIZED' });
      const okCurrent = await AuthService.verifyPassword(user.passwordHash, input.currentPassword);
      if (!okCurrent) {
        throw new TRPCError({ code: 'UNAUTHORIZED', message: 'رمز فعلی اشتباه است' });
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await AuthService.hashPassword(input.newPassword) },
      });
      prisma.auditLog
        .create({
          data: {
            userId: user.id,
            entityType: 'USER',
            entityId: user.id,
            reason: 'PASSWORD_CHANGED_SELF',
            severity: 'INFO',
          },
        })
        .catch(() => null);
      return { ok: true as const };
    }),

  // Fix: از authedProcedure (فقط نیاز به لاگین) استفاده می‌کند، نه
  // protectedProcedure(Permission.USERS_READ) — چون خروج از حساب باید برای
  // همه‌ی نقش‌های لاگین‌شده کار کند، نه فقط نقش‌هایی که USERS_READ دارند.
  logout: authedProcedure
    .mutation(async ({ ctx }) => {
      await prisma.session.update({ where: { id: ctx.user!.sessionId }, data: { revokedAt: new Date() } });
      return { success: true };
    }),

  // Fix: همان استدلال logout.
  me: authedProcedure
    .query(({ ctx }) => {
      return { id: ctx.user.id, email: ctx.user.email, mobile: ctx.user.mobile, role: ctx.user.role, warehouseIds: parseWarehouseIds(ctx.user.warehouseIds), name: ctx.user.name };
    }),

  impersonate: protectedProcedure(Permission.ROLES_ASSIGN)
    // Fix: schema واقعی از cuid() استفاده می‌کند، نه uuid()
    .input(z.object({ targetUserId: z.string().cuid() }))
    .mutation(async ({ input, ctx }) => {
      try {
        const targetUser = await prisma.user.findUnique({ where: { id: input.targetUserId } });
        if (!targetUser) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر هدف یافت نشد' });

        RBACService.enforceImpersonationHierarchy(ctx.user!.role as import("@prisma/client").SystemRole, targetUser.role);

        const expiresAt = new Date(Date.now() + IMPERSONATION_EXPIRY_MS);
        
        // Fix: رفع خطای تکرار userId. فیلد دوم actorId است.
        const session = await prisma.session.create({
          data: { 
            userId: targetUser.id, 
            token: randomUUID(), 
            expiresAt, 
            actorId: ctx.user!.id 
          }
        });

        // Fix: ثبت Audit Log مطابق با اسکیمای دیتابیس (حذف action و اضافه کردن reason)
        prisma.auditLog.create({
          data: {
            userId: ctx.user!.id,
            entityType: 'USER',
            entityId: targetUser.id,
            reason: 'IMPERSONATE_START',
            severity: 'INFO',
          }
        }).catch((err) => console.error('[AuditLog] Failed to record impersonation:', err));

        // Fix: رفع خطای تکرار userId در پیلود توکن
        return await signToken({
          userId: targetUser.id,
          sessionId: session.id,
          role: targetUser.role,
          warehouseIds: parseWarehouseIds(targetUser.warehouseIds),
          tokenVersion: targetUser.tokenVersion,
          actorId: ctx.user!.id
        }, expiresAt);
      } catch (e) { throw mapAuthErrorToTRPC(e); }
    }),

};
