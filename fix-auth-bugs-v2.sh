#!/usr/bin/env bash
set -euo pipefail

# ==========================================================
# اسکریپت رفع باگ‌های بازگشتی + باگ منطقی جدید در hasScope
#
# باگ‌های بازگشتی (قبلاً رفع شده بودن، دوباره برگشتن):
#   ۱. Fetch API headers.authorization همیشه undefined است
#   ۲. z.string().uuid() باید z.string().cuid() باشد
#   ۳. me/logout پشت Permission.USERS_READ قفل شده‌اند
#   ۴. mapAuthErrorToTRPC خطای NOT_FOUND دستی را می‌بلعد
#   ۵. ثبت AuditLog برای impersonate حذف شده بود
#
# باگ جدید:
#   ۶. hasScope با warehouseIds خالی، MANAGER/SUPER_ADMIN را هم
#      قفل می‌کند (fail-open برعکس، باید fail-closed + بای‌پس
#      صریح بر اساس نقش باشد)
# ==========================================================

cd ~/shop || { echo "❌ پوشه ~/shop پیدا نشد"; exit 1; }

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR=~/shop/.backups/auth-fix-$TIMESTAMP
mkdir -p "$BACKUP_DIR"

echo "=================================================="
echo "🔒 پشتیبان‌گیری قبل از هر تغییری"
echo "=================================================="

FILES_TO_BACKUP=(
  "modules/auth/domain/errors.ts"
  "modules/auth/services/RBACService.ts"
  "modules/auth/routers/trpc.ts"
  "modules/auth/routers/authRouter.ts"
  "modules/inventory/router.ts"
)

for f in "${FILES_TO_BACKUP[@]}"; do
  if [ -f "$f" ]; then
    mkdir -p "$BACKUP_DIR/$(dirname "$f")"
    cp "$f" "$BACKUP_DIR/$f"
    echo "  ✔ بکاپ گرفته شد: $f"
  else
    echo "  ⚠ فایل پیدا نشد (رد شد): $f"
  fi
done

echo ""
echo "=================================================="
echo "🔧 [۱/۵] بازنویسی modules/auth/domain/errors.ts"
echo "   (رفع بلعیده‌شدن TRPCError دستی مثل NOT_FOUND)"
echo "=================================================="

cat > modules/auth/domain/errors.ts << 'EOF'
// ==========================================================
// DOMAIN: Auth & RBAC - Custom Error Classes & Mapper
// ==========================================================

import { TRPCError } from '@trpc/server';

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
    Object.setPrototypeOf(this, AuthError.prototype);
  }
}

export class UnauthorizedError extends AuthError {
  constructor(message = 'احراز هویت الزامی است') {
    super(message);
    this.name = 'UnauthorizedError';
    Object.setPrototypeOf(this, UnauthorizedError.prototype);
  }
}

export class ForbiddenError extends AuthError {
  constructor(message = 'دسترسی کافی ندارید') {
    super(message);
    this.name = 'ForbiddenError';
    Object.setPrototypeOf(this, ForbiddenError.prototype);
  }
}

/**
 * Maps domain AuthErrors to tRPC errors to prevent 500 Internal Server Errors.
 * IMPORTANT: If the error is already a TRPCError (e.g. NOT_FOUND thrown
 * manually inside a route handler), it must be passed through unchanged —
 * otherwise it gets swallowed here and silently downgraded to a generic
 * INTERNAL_SERVER_ERROR (500), hiding the real, more useful error code.
 *
 * NOTE: This exact check was removed in a later rewrite of this file and
 * had to be re-added. If you regenerate this file from scratch again,
 * make sure this check survives.
 */
export function mapAuthErrorToTRPC(error: unknown): TRPCError {
  if (error instanceof TRPCError) {
    return error;
  }
  if (error instanceof UnauthorizedError) {
    return new TRPCError({ code: 'UNAUTHORIZED', message: error.message });
  }
  if (error instanceof ForbiddenError) {
    return new TRPCError({ code: 'FORBIDDEN', message: error.message });
  }
  return new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'خطای داخلی سرور' });
}
EOF
echo "  ✔ انجام شد."

echo ""
echo "=================================================="
echo "🔧 [۲/۵] بازنویسی modules/auth/services/RBACService.ts"
echo "   (رفع باگ hasScope: fail-closed + بای‌پس صریح بر اساس نقش)"
echo "=================================================="

cat > modules/auth/services/RBACService.ts << 'EOF'
// ==========================================================
// SERVICE: RBAC (Role-Based Access Control)
// ==========================================================
import { Permission, SystemRole } from '@prisma/client';
import { getRolePermissions } from '../domain/roles';
import { ForbiddenError } from '../domain/errors';
import type { Scope } from '../domain/permissions';

const ROLE_HIERARCHY: Record<SystemRole, number> = {
  SUPER_ADMIN: 100,
  MANAGER: 80,
  INVENTORY_MANAGER: 50,
  CASHIER: 30,
  CUSTOMER: 10,
};

/**
 * Roles that bypass warehouse scoping entirely and get global access,
 * REGARDLESS of what their `warehouseIds` array contains (empty or not).
 *
 * This is intentionally an explicit, role-based allowlist rather than
 * relying on "empty array = global access" — that convention is fragile:
 * if a non-privileged role's warehouseIds is accidentally left empty
 * (bug, forgotten seed step, migration gap), it must NOT silently grant
 * global access. Fail-closed by default; global access is opt-in per role.
 */
const GLOBAL_SCOPE_ROLES: ReadonlySet<SystemRole> = new Set(['SUPER_ADMIN', 'MANAGER']);

export class RBACService {
  static hasPermission(role: SystemRole, requiredPermission: Permission): boolean {
    return getRolePermissions(role).has(requiredPermission);
  }

  /**
   * Determines whether a user has access to a given warehouse-scoped resource.
   *
   * - SUPER_ADMIN / MANAGER: always true (global access by role, not by
   *   array emptiness).
   * - Every other role: true only if resourceWarehouseId is explicitly
   *   present in the user's warehouseIds. An empty array means NO access
   *   (fail-closed), not global access.
   */
  static hasScope(
    role: SystemRole,
    userWarehouseIds: string[],
    resourceWarehouseId: string | undefined
  ): boolean {
    if (GLOBAL_SCOPE_ROLES.has(role)) return true;
    if (!resourceWarehouseId) return false;
    return userWarehouseIds.includes(resourceWarehouseId);
  }

  static enforcePermission(role: SystemRole, requiredPermission: Permission): void {
    if (!this.hasPermission(role, requiredPermission)) {
      throw new ForbiddenError(`Missing permission: ${requiredPermission}`);
    }
  }

  static enforceScope(role: SystemRole, userWarehouseIds: string[], resourceScope: Scope): void {
    if (!this.hasScope(role, userWarehouseIds, resourceScope.warehouseId)) {
      throw new ForbiddenError('Warehouse scope violation');
    }
  }

  static enforceImpersonationHierarchy(impersonatorRole: SystemRole, targetRole: SystemRole): void {
    if (ROLE_HIERARCHY[impersonatorRole] <= ROLE_HIERARCHY[targetRole]) {
      throw new ForbiddenError('Cannot impersonate a user with equal or higher role privileges.');
    }
  }
}
EOF
echo "  ✔ انجام شد."
echo "  ⚠ توجه: امضای enforceScope/hasScope تغییر کرد (role اضافه شد)."
echo "     در قدم بعدی، فراخوانی‌ش در trpc.ts هم متناظر اصلاح می‌شود."

echo ""
echo "=================================================="
echo "🔧 [۳/۵] بازنویسی modules/auth/routers/trpc.ts"
echo "   (رفع خواندن هدر Authorization + اضافه‌کردن authedProcedure"
echo "    + هماهنگی فراخوانی enforceScope با امضای جدید)"
echo "=================================================="

cat > modules/auth/routers/trpc.ts << 'EOF'
// ==========================================================
// ROUTERS: Unified tRPC Context & Protected Procedure
// ==========================================================
import { initTRPC, TRPCError } from '@trpc/server';
import { Prisma } from '@prisma/client';
import superjson from 'superjson';
import { verifyToken, SessionPayload } from '../infrastructure/token';
import { Permission } from '../domain/permissions';
import { RBACService } from '../services/RBACService';
import { mapAuthErrorToTRPC } from '../domain/errors';
import { prisma } from '../../../lib/prisma';

export type SafeUser = Omit<Prisma.UserGetPayload<{}>, 'passwordHash'>;
export interface Context { user: SafeUser | null; session: SessionPayload | null; }

/**
 * Extracts the Bearer token from the Authorization header.
 *
 * fetchRequestHandler (used in app/api/trpc/[trpc]/route.ts) passes a
 * standard Fetch API `Request`, where `req.headers` is a `Headers`
 * instance — headers can ONLY be read via `.get('authorization')`, NOT
 * `req.headers.authorization` (which is always undefined on a Headers
 * instance). This function supports both styles defensively, in case the
 * context is ever created from a different adapter (e.g. Node req/res).
 *
 * NOTE: This exact fix was lost once already when trpc.ts was regenerated
 * from an older version. If you rewrite this file again, keep this check.
 */
function extractBearerToken(req: any): string | null {
  const headers = req?.headers;
  if (!headers) return null;

  const rawValue =
    typeof headers.get === 'function'
      ? headers.get('authorization')
      : headers.authorization;

  if (!rawValue || typeof rawValue !== 'string' || !rawValue.startsWith('Bearer ')) {
    return null;
  }

  return rawValue.substring(7);
}

export const createContext = async (opts: any): Promise<Context> => {
  const req = opts.req;
  const token = extractBearerToken(req);
  if (!token) return { user: null, session: null };

  try {
    const sessionPayload = await verifyToken(token);
    const dbSession = await prisma.session.findUnique({ where: { id: sessionPayload.sessionId } });
    if (!dbSession || dbSession.expiresAt < new Date() || dbSession.revokedAt !== null) {
      return { user: null, session: null };
    }

    const user = await prisma.user.findUnique({
      where: { id: sessionPayload.userId },
      select: { id: true, email: true, name: true, role: true, warehouseIds: true, tokenVersion: true, createdAt: true, updatedAt: true }
    });
    if (!user) return { user: null, session: null };

    if (user.tokenVersion !== sessionPayload.tokenVersion) return { user: null, session: null };

    return { user, session: sessionPayload };
  } catch (e) {
    return { user: null, session: null };
  }
};

const t = initTRPC.context<Context>().create({ transformer: superjson });

export const router = t.router;
export const publicProcedure = t.procedure;

/**
 * Authenticated-only procedure: requires a valid session but does NOT
 * enforce any specific Permission. Use this for routes every logged-in
 * user must be able to reach regardless of role — e.g. `me`, `logout`.
 *
 * Do NOT use protectedProcedure(Permission.USERS_READ) for these: most
 * roles (CASHIER, INVENTORY_MANAGER, CUSTOMER) don't hold that permission
 * and would be locked out of reading their own profile or logging out.
 *
 * NOTE: This was previously removed when trpc.ts was regenerated. Keep it.
 */
export const authedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.user || !ctx.session) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'احراز هویت الزامی است' });
  }
  return next({ ctx: { ...ctx, user: ctx.user, session: ctx.session } });
});

type ScopeGetter<TInput> = (input: TInput, ctx: Context) => { warehouseId?: string };
export function protectedProcedure<TInput = undefined>(requiredPermission: Permission, scopeGetter?: ScopeGetter<TInput>) {
  return t.procedure.use(async ({ ctx, next, input }) => {
    if (!ctx.user || !ctx.session) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'احراز هویت الزامی است' });
    try {
      RBACService.enforcePermission(ctx.user.role, requiredPermission);
      if (scopeGetter) {
        const resourceScope = scopeGetter(input as TInput, ctx);
        // Fix: enforceScope now needs role too, to correctly grant global
        // access to SUPER_ADMIN/MANAGER without relying on empty-array
        // semantics (see RBACService.ts for the full explanation).
        RBACService.enforceScope(ctx.user.role, ctx.user.warehouseIds as string[], resourceScope);
      }
    } catch (e) { throw mapAuthErrorToTRPC(e); }
    return next({ ctx: { ...ctx, user: ctx.user, session: ctx.session } });
  });
}
EOF
echo "  ✔ انجام شد."

echo ""
echo "=================================================="
echo "🔧 [۴/۵] بازنویسی modules/auth/routers/authRouter.ts"
echo "   (رفع uuid->cuid، authedProcedure برای me/logout،"
echo "    بازگرداندن ثبت AuditLog برای impersonate)"
echo "=================================================="

cat > modules/auth/routers/authRouter.ts << 'EOF'
// ==========================================================
// ROUTER: Authentication & RBAC Endpoints
// ==========================================================
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { publicProcedure, protectedProcedure, authedProcedure } from './trpc';
import { AuthService } from '../services/AuthService';
import { signToken } from '../infrastructure/token';
import { Permission } from '../domain/permissions';
import { mapAuthErrorToTRPC } from '../domain/errors';
import { RBACService } from '../services/RBACService';
import { SESSION_EXPIRY_MS, IMPERSONATION_EXPIRY_MS } from '../domain/constants';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../../lib/prisma';

export const authRouter = {
  login: publicProcedure
    .input(z.object({ email: z.string().email(), password: z.string().min(8) }))
    .mutation(async ({ input }) => {
      try {
        const user = await AuthService.validateUser(input.email, input.password);
        const expiresAt = new Date(Date.now() + SESSION_EXPIRY_MS);
        const session = await prisma.session.create({ data: { userId: user.id, token: randomUUID(), expiresAt } });
        const jwt = await signToken({
          userId: user.id,
          sessionId: session.id,
          role: user.role,
          warehouseIds: user.warehouseIds as string[],
          tokenVersion: user.tokenVersion
        }, expiresAt);
        return { token: jwt, user: { id: user.id, email: user.email, role: user.role, warehouseIds: user.warehouseIds } };
      } catch (e) { throw mapAuthErrorToTRPC(e); }
    }),

  // Fix: از authedProcedure (فقط نیاز به لاگین) استفاده می‌کند، نه
  // protectedProcedure(Permission.USERS_READ) — چون خروج از حساب باید برای
  // همه‌ی نقش‌های لاگین‌شده کار کند، نه فقط نقش‌هایی که USERS_READ دارند.
  logout: authedProcedure
    .mutation(async ({ ctx }) => {
      await prisma.session.update({ where: { id: ctx.session!.sessionId }, data: { revokedAt: new Date() } });
      return { success: true };
    }),

  // Fix: همان استدلال logout.
  me: authedProcedure
    .query(({ ctx }) => {
      return { id: ctx.user.id, email: ctx.user.email, role: ctx.user.role, warehouseIds: ctx.user.warehouseIds, name: ctx.user.name };
    }),

  impersonate: protectedProcedure(Permission.ROLES_ASSIGN)
    // Fix: schema واقعی از cuid() استفاده می‌کند، نه uuid()
    .input(z.object({ targetUserId: z.string().cuid() }))
    .mutation(async ({ input, ctx }) => {
      try {
        const targetUser = await prisma.user.findUnique({ where: { id: input.targetUserId } });
        if (!targetUser) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر هدف یافت نشد' });

        RBACService.enforceImpersonationHierarchy(ctx.user!.role, targetUser.role);

        const expiresAt = new Date(Date.now() + IMPERSONATION_EXPIRY_MS);
        const session = await prisma.session.create({
          data: { userId: targetUser.id, token: randomUUID(), expiresAt, actorId: ctx.user!.id }
        });

        // Fix: ثبت Audit Log که در یک بازنویسی قبلی حذف شده بود.
        // best-effort است و هرگز نباید جریان اصلی impersonation را متوقف
        // کند، پس خطایش فقط لاگ می‌شود، throw نمی‌شود.
        prisma.auditLog.create({
          data: {
            actorId: ctx.user!.id,
            userId: targetUser.id,
            action: 'IMPERSONATE_START',
            entity: 'User',
            entityId: targetUser.id,
            metadata: JSON.stringify({ targetRole: targetUser.role, sessionId: session.id }),
          }
        }).catch((err) => console.error('[AuditLog] Failed to record impersonation:', err));

        return await signToken({
          userId: targetUser.id,
          sessionId: session.id,
          role: targetUser.role,
          warehouseIds: targetUser.warehouseIds as string[],
          tokenVersion: targetUser.tokenVersion,
          actorId: ctx.user!.id
        }, expiresAt);
      } catch (e) { throw mapAuthErrorToTRPC(e); }
    }),

  adjustStock: protectedProcedure(
    Permission.INVENTORY_ADJUST,
    (input: { warehouseId: string }, ctx) => ({ warehouseId: input.warehouseId })
  )
    // Fix: schema واقعی از cuid() استفاده می‌کند، نه uuid()
    .input(z.object({ warehouseId: z.string().cuid(), itemId: z.string().cuid(), amount: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      return { success: true, adjustedBy: ctx.session?.actorId || ctx.user!.id };
    }),
};
EOF
echo "  ✔ انجام شد."

echo ""
echo "=================================================="
echo "🔧 [۵/۵] پچ modules/inventory/router.ts (uuid -> cuid)"
echo "   (menuItemId و kitchenWarehouseId؛ referenceId دست‌نخورده"
echo "    می‌ماند چون Order.id فرمتش هنوز جای دیگری تعیین می‌شود)"
echo "=================================================="

if [ -f modules/inventory/router.ts ]; then
  if grep -q "menuItemId: z\.string()\.uuid()" modules/inventory/router.ts; then
    sed -i "s/menuItemId: z\.string()\.uuid()/menuItemId: z.string().cuid()/" modules/inventory/router.ts
    echo "  ✔ menuItemId اصلاح شد."
  else
    echo "  ℹ الگوی uuid برای menuItemId پیدا نشد (شاید قبلاً cuid بوده) — رد شد."
  fi

  if grep -q "kitchenWarehouseId: z\.string()\.uuid()" modules/inventory/router.ts; then
    sed -i "s/kitchenWarehouseId: z\.string()\.uuid()/kitchenWarehouseId: z.string().cuid()/" modules/inventory/router.ts
    echo "  ✔ kitchenWarehouseId اصلاح شد."
  else
    echo "  ℹ الگوی uuid برای kitchenWarehouseId پیدا نشد (شاید قبلاً cuid بوده) — رد شد."
  fi
else
  echo "  ⚠ modules/inventory/router.ts پیدا نشد — رد شد."
fi

echo ""
echo "=================================================="
echo "✅ بررسی نهایی"
echo "=================================================="

echo ""
echo "--- بررسی هدر در trpc.ts ---"
grep -n "headers.get\|extractBearerToken" modules/auth/routers/trpc.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی authedProcedure در trpc.ts و استفاده‌اش در authRouter.ts ---"
grep -n "authedProcedure" modules/auth/routers/trpc.ts modules/auth/routers/authRouter.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی TRPCError passthrough در errors.ts ---"
grep -n "error instanceof TRPCError" modules/auth/domain/errors.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی GLOBAL_SCOPE_ROLES در RBACService.ts (رفع باگ hasScope) ---"
grep -n "GLOBAL_SCOPE_ROLES" modules/auth/services/RBACService.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی فراخوانی جدید enforceScope (با role) در trpc.ts ---"
grep -n "enforceScope(ctx.user.role" modules/auth/routers/trpc.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی ثبت AuditLog برای impersonate ---"
grep -n "IMPERSONATE_START" modules/auth/routers/authRouter.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی cuid در authRouter.ts ---"
grep -n "cuid()" modules/auth/routers/authRouter.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی uuid باقی‌مانده در auth/inventory (باید فقط referenceId باشد) ---"
grep -n "\.uuid()" modules/auth/routers/authRouter.ts modules/inventory/router.ts 2>/dev/null || echo "  ✔ هیچ uuid باقی نمانده."

echo ""
echo "=================================================="
echo "🎉 همه‌ی مراحل اجرا شد."
echo "📦 بکاپ فایل‌های اصلی اینجاست: $BACKUP_DIR"
echo ""
echo "⚠️  یادآوری مهم (این بار عمداً تکرار می‌کنم چون قبلاً از دست رفت):"
echo "   این ۵ باگ یک بار قبلاً هم رفع شده بودن و دوباره برگشتن — احتمالاً"
echo "   چون از یک نسخه‌ی قدیمی‌تر فایل‌ها دوباره شروع شده یا merge درست"
echo "   انجام نشده. لطفاً از این پس فایل‌های اصلاح‌شده رو به‌عنوان مرجع"
echo "   نگه دار (یا با git commit کن) تا این چرخه دوباره تکرار نشه."
echo ""
echo "قدم بعدی — تست‌های حیاتی:"
echo "  ۱. سرور dev رو ری‌استارت کن"
echo "  ۲. لاگین کن، توکن بگیر، auth.me رو صدا بزن — نباید UNAUTHORIZED بده"
echo "  ۳. یه کاربر CASHIER رو تست کن — me/logout نباید FORBIDDEN بده"
echo "  ۴. یه SUPER_ADMIN/MANAGER با warehouseIds خالی رو تست کن —"
echo "     adjustStock روی هر انباری باید کار کند (این باگ تازه‌ی hasScope بود)"
echo "  ۵. یه INVENTORY_MANAGER با warehouseIds خالی رو تست کن —"
echo "     adjustStock باید FORBIDDEN بدهد (fail-closed برای نقش‌های غیرمدیر)"
echo "=================================================="

