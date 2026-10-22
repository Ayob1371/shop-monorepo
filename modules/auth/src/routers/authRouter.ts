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

export const authRouter = {
  login: publicProcedure                                  
    .input(z.object({ email: z.string().email(), password: z.string().min(8) }))
    .mutation(async ({ input, ctx }) => {
      // لاگ ورود — هر تلاش (موفق/ناموفق) ثبت می‌شود؛ خطای لاگ هرگز login را نمی‌شکند
      const audit = (ok: boolean, userId?: string, role?: string, reason?: string) =>
        prisma.loginAudit
          .create({
            data: {
              email: input.email,
              userId,
              role,
              ok,
              reason,
              ip: ctx.reqInfo?.ip ?? null,
              userAgent: ctx.reqInfo?.userAgent ?? null,
            },
          })
          .catch(() => null);
      try {
        const user = await AuthService.validateUser(input.email, input.password);
        const expiresAt = new Date(Date.now() + SESSION_EXPIRY_MS);
        const session = await prisma.session.create({ data: { userId: user.id, token: randomUUID(), expiresAt } });
        const jwt = await signToken({
          userId: user.id,
          sessionId: session.id,
          role: user.role,
          warehouseIds: parseWarehouseIds(user.warehouseIds),
          tokenVersion: user.tokenVersion
        }, expiresAt);
        audit(true, user.id, user.role);
        return { token: jwt, user: { id: user.id, email: user.email, role: user.role, warehouseIds: parseWarehouseIds(user.warehouseIds) } };
      } catch (e) {
        audit(false, undefined, undefined, e instanceof Error ? e.message.slice(0, 120) : 'UNKNOWN');
        throw mapAuthErrorToTRPC(e);
      }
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
      return { id: ctx.user.id, email: ctx.user.email, role: ctx.user.role, warehouseIds: parseWarehouseIds(ctx.user.warehouseIds), name: ctx.user.name };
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
