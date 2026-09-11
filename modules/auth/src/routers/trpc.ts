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
import { prisma } from '@shop/database';
import { parseWarehouseIds } from '../domain/warehouseScope';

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
      select: { id: true, email: true, name: true, role: true, warehouseIds: true, tokenVersion: true, walletBalance: true, createdAt: true, updatedAt: true }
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
        RBACService.enforceScope(ctx.user.role, parseWarehouseIds(ctx.user.warehouseIds), resourceScope);
      }
    } catch (e) { throw mapAuthErrorToTRPC(e); }
    return next({ ctx: { ...ctx, user: ctx.user, session: ctx.session } });
  });
}
