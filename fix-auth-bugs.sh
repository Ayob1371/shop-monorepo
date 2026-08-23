#!/usr/bin/env bash
set -euo pipefail

# ==========================================================
# اسکریپت رفع ۴ باگ بحرانی ماژول Auth
# ۱. Fetch API headers.authorization همیشه undefined است
# ۲. z.string().uuid() باید z.string().cuid() باشد (طبق schema واقعی)
# ۳. me/logout پشت Permission.USERS_READ قفل شده‌اند (باید فقط auth لازم باشد)
# ۴. mapAuthErrorToTRPC خطای NOT_FOUND دستی را می‌بلعد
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
echo "🔧 [۱/۴] بازنویسی modules/auth/domain/errors.ts"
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
echo "🔧 [۲/۴] بازنویسی modules/auth/routers/trpc.ts"
echo "   (رفع خواندن هدر Authorization زیر Fetch API + افزودن authedProcedure)"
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
      select: { id: true, email: true, name: true, role: true, warehouseId: true, createdAt: true, updatedAt: true }
    });
    if (!user) return { user: null, session: null };
    return { user, session: sessionPayload };
  } catch (e) {
    return { user: null, session: null };
  }
};

const t = initTRPC.context<Context>().create({
  transformer: superjson,
});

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
        RBACService.enforceScope(ctx.user.warehouseId, resourceScope);
      }
    } catch (e) { throw mapAuthErrorToTRPC(e); }
    return next({ ctx: { ...ctx, user: ctx.user, session: ctx.session } });
  });
}
EOF
echo "  ✔ انجام شد."

echo ""
echo "=================================================="
echo "🔧 [۳/۴] بازنویسی modules/auth/routers/authRouter.ts"
echo "   (رفع uuid->cuid، استفاده از authedProcedure برای me/logout،"
echo "    و افزودن ثبت Audit Log برای impersonate)"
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
    .input(z.object({
      email: z.string().email(),
      password: z.string().min(8, 'رمز عبور باید حداقل ۸ کاراکتر باشد'),
    }))
    .mutation(async ({ input }) => {
      try {
        const user = await AuthService.validateUser(input.email, input.password);
        const expiresAt = new Date(Date.now() + SESSION_EXPIRY_MS);
        const session = await prisma.session.create({
          data: { userId: user.id, token: randomUUID(), expiresAt: expiresAt }
        });
        const jwt = await signToken({
          userId: user.id, sessionId: session.id, role: user.role, warehouseId: user.warehouseId
        }, expiresAt);
        return {
          token: jwt,
          user: { id: user.id, email: user.email, role: user.role, warehouseId: user.warehouseId }
        };
      } catch (e) { throw mapAuthErrorToTRPC(e); }
    }),

  // Fix: از authedProcedure (فقط نیاز به لاگین) استفاده می‌کند، نه
  // protectedProcedure(Permission.USERS_READ) — چون خروج از حساب باید برای
  // همه‌ی نقش‌های لاگین‌شده کار کند، نه فقط نقش‌هایی که USERS_READ دارند.
  logout: authedProcedure
    .mutation(async ({ ctx }) => {
      await prisma.session.update({
        where: { id: ctx.session!.sessionId },
        data: { revokedAt: new Date() }
      });
      return { success: true };
    }),

  // Fix: همان استدلال logout — هر کاربر احراز‌هویت‌شده باید بتواند
  // پروفایل خودش را ببیند.
  me: authedProcedure
    .query(({ ctx }) => {
      return {
        id: ctx.user.id, email: ctx.user.email, role: ctx.user.role,
        warehouseId: ctx.user.warehouseId, name: ctx.user.name
      };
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
          data: { userId: targetUser.id, token: randomUUID(), expiresAt: expiresAt, impersonatedBy: ctx.user!.id }
        });

        // ثبت Audit Log — best-effort است و هرگز نباید جریان اصلی
        // impersonation را متوقف کند، پس خطایش فقط لاگ می‌شود، throw نمی‌شود.
        prisma.auditLog.create({
          data: {
            userId: ctx.user!.id,
            action: 'IMPERSONATE_START',
            entity: 'User',
            entityId: targetUser.id,
            metadata: JSON.stringify({ targetRole: targetUser.role, sessionId: session.id }),
          }
        }).catch((err) => console.error('[AuditLog] Failed to record impersonation:', err));

        return await signToken({
          userId: targetUser.id, sessionId: session.id, role: targetUser.role,
          warehouseId: targetUser.warehouseId, impersonatedBy: ctx.user!.id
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
      return { success: true, adjustedBy: ctx.user!.id };
    }),
};
EOF
echo "  ✔ انجام شد."

echo ""
echo "=================================================="
echo "🔧 [۴/۴] پچ modules/inventory/router.ts (uuid -> cuid)"
echo "   (menuItemId و kitchenWarehouseId به MenuItem/Warehouse اشاره"
echo "    دارند که هر دو با cuid() تولید می‌شوند. referenceId دست‌نخورده"
echo "    می‌ماند چون Order.id هیچ @default ندارد و فرمتش را جای دیگری"
echo "    از پروژه تعیین می‌کند.)"
echo "=================================================="

if [ -f modules/inventory/router.ts ]; then
  if grep -q "menuItemId: z\.string()\.uuid()" modules/inventory/router.ts; then
    sed -i "s/menuItemId: z\.string()\.uuid()/menuItemId: z.string().cuid()/" modules/inventory/router.ts
    echo "  ✔ menuItemId اصلاح شد."
  else
    echo "  ⚠ الگوی menuItemId پیدا نشد — لطفاً دستی چک کن."
  fi

  if grep -q "kitchenWarehouseId: z\.string()\.uuid()" modules/inventory/router.ts; then
    sed -i "s/kitchenWarehouseId: z\.string()\.uuid()/kitchenWarehouseId: z.string().cuid()/" modules/inventory/router.ts
    echo "  ✔ kitchenWarehouseId اصلاح شد."
  else
    echo "  ⚠ الگوی kitchenWarehouseId پیدا نشد — لطفاً دستی چک کن."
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
echo "--- بررسی cuid در authRouter.ts ---"
grep -n "cuid()" modules/auth/routers/authRouter.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی uuid باقی‌مانده (نباید چیزی نشون بده جز موارد دیگه) ---"
grep -n "\.uuid()" modules/auth/routers/authRouter.ts modules/inventory/router.ts 2>/dev/null || echo "  ✔ هیچ uuid باقی نمانده."

echo ""
echo "--- بررسی TRPCError passthrough در errors.ts ---"
grep -n "error instanceof TRPCError" modules/auth/domain/errors.ts || echo "  ⚠ چیزی پیدا نشد!"

echo ""
echo "--- بررسی authedProcedure برای me/logout ---"
grep -n "^  logout:\|^  me:" modules/auth/routers/authRouter.ts

echo ""
echo "=================================================="
echo "🎉 همه‌ی مراحل اجرا شد."
echo "📦 بکاپ فایل‌های اصلی اینجاست: $BACKUP_DIR"
echo ""
echo "قدم بعدی:"
echo "  ۱. سرور dev رو ری‌استارت کن"
echo "  ۲. لاگین کن و توکن بگیر"
echo "  ۳. با همون توکن، endpoint 'me' رو صدا بزن — باید دیگه"
echo "     UNAUTHORIZED نده (این باگ اصلی بود که همه‌چیز رو قفل کرده بود)"
echo "  ۴. با یه نقش CASHIER هم لاگین کن و me/logout رو تست کن"
echo "     تا مطمئن بشی دیگه قفل نیستن"
echo "=================================================="
