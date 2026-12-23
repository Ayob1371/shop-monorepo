// ==========================================================
// CORE: Unified tRPC instance — one router, one transformer, one policy
// ==========================================================
import { initTRPC, TRPCError } from '@trpc/server';
import { Permission, SystemRole } from '@prisma/client';
import superjson from 'superjson';
import { ZodError } from 'zod';
import { Context } from './context';
import { SCOPE_TO_PERMISSION, getRolePermissions } from './rbac';

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const isProd = process.env.NODE_ENV === 'production';
    const isZod = error.cause instanceof ZodError;
    return {
      ...shape,
      message: isZod ? 'Invalid input.' : shape.message,
      data: {
        ...shape.data,
        stack: isProd ? undefined : shape.data.stack,
        zodError: isZod ? (isProd ? null : (error.cause as ZodError).flatten()) : null,
      },
    };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

/**
 * authedProcedure: کاربر و سشن زنده را تضمین می‌کند — createContext قبلاً
 * JWT + Session (revoked/expired) + tokenVersion را بررسی کرده است.
 */
export const authedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'احراز هویت الزامی است' });
  return next({ ctx: { ...ctx, user: ctx.user } });
});

/**
 * tenantProcedure: requires an explicitly resolved ACTIVE shop membership.
 * Platform SUPER_ADMIN may operate within an explicitly resolved shop, but
 * never receives an implicit shop selection.
 */
export const tenantProcedure = authedProcedure.use(({ ctx, next }) => {
  const user = ctx.user!;
  if (!user.shopId || (!user.membershipId && user.role !== 'SUPER_ADMIN')) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'An active membership in the selected shop is required.',
    });
  }
  return next({ ctx });
});

/**
 * protectedProcedure پایه: معادل authedProcedure. ماژول auth با .use روی آن
 * Permission و warehouse-scope اضافه می‌کند — و این یعنی کل پلتفرم از
 * «یک instance tRPC» استفاده می‌کند (پایان ۴ دنیای موازی).
 */
export const protectedProcedure = authedProcedure;

/**
 * scopedProcedure: نگاشت scopeهای رشته‌ای قدیمی ('catalog:write' و ...)
 * به Permissionهای واقعی + چک ماتریس نقش‌ها. این scopeها فقط به‌خاطر
 * mock قبلی کار می‌کردند؛ از این پس واقعی و نقش‌محور چک می‌شوند.
 */
export const scopedProcedure = (scope: string) => {
  const permission = SCOPE_TO_PERMISSION[scope];
  if (!permission) {
    // خطای پیکربندی در زمان بوت — نه در زمان درخواست
    throw new Error(`Unknown scope: ${scope}`);
  }
  return tenantProcedure.use(({ ctx, next }) => {
    const perms = getRolePermissions(ctx.user.role as SystemRole);
    const allowed = perms.has(Permission.ALL_PERMISSIONS) || perms.has(permission);
    if (!allowed) {
      throw new TRPCError({ code: 'FORBIDDEN', message: `Missing scope: ${scope}` });
    }
    return next();
  });
};
