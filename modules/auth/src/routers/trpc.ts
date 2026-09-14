// ==========================================================
// AUTH ROUTERS: procedures اختصاصی ماژول auth
// ==========================================================
// Context و JWT infra از هسته می‌آیند؛ این فایل فقط procedure های
// Permission-محور را با RBACService ماژول می‌سازد.
import { TRPCError } from '@trpc/server';
import { authedProcedure as coreAuthed, protectedProcedure as coreProtected } from '@shop/core';
import { Permission } from '../domain/permissions';
import { RBACService } from '../services/RBACService';
import { mapAuthErrorToTRPC } from '../domain/errors';
import { parseWarehouseIds } from '../domain/warehouseScope';

// re-export برای همسایگی روترها
export { router, publicProcedure } from '@shop/core';

// authedProcedure: هسته تضمین می‌کند user/session زنده‌اند؛ اینجا فقط re-export
export const authedProcedure = coreAuthed;

type ScopeGetter<TInput> = (input: TInput, ctx: { user: { role: string; warehouseIds: unknown } }) => { warehouseId?: string };

/**
 * protectedProcedure با Permission + scope انبار — امضای سازگار با قبل.
 * role از کانتکست (رشته‌ی enum دیتابیس) به‌صورت type-cast به SystemRole
 * پاس می‌شود چون ماتریس RBAC همان مقادیر را دارد.
 */
export function protectedProcedure<TInput = undefined>(
  requiredPermission: Permission,
  scopeGetter?: ScopeGetter<TInput>
) {
  return coreProtected.use(async ({ ctx, next, input }) => {
    const role = ctx.user!.role as import('@prisma/client').SystemRole;
    try {
      RBACService.enforcePermission(role, requiredPermission);
      if (scopeGetter) {
        const resourceScope = scopeGetter(input as TInput, ctx as any);
        RBACService.enforceScope(role, parseWarehouseIds(ctx.user!.warehouseIds), resourceScope);
      }
    } catch (e) { throw mapAuthErrorToTRPC(e); }
    return next({ ctx });
  });
}
