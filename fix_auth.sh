#!/bin/bash
echo "1. Installing missing dependencies (zod)..."
npm install zod

echo "2. Patching Prisma Schema for revokedAt safely..."
node -e "
const fs = require('fs');
let s = fs.readFileSync('prisma/schema.prisma', 'utf8');
if (!s.includes('revokedAt')) {
  s = s.replace(/(expiresAt\s+DateTime\s*\n)/, '\$1\n  /// Tracks if the session was manually revoked\n  revokedAt      DateTime?');
  fs.writeFileSync('prisma/schema.prisma', s);
  console.log('Schema patched!');
} else {
  console.log('Schema already patched.');
}
"

echo "3. Generating Prisma Client..."
npx prisma generate
npx prisma db push

echo "4. Fixing permissions.ts (Type to Value export)..."
cat > modules/auth/domain/permissions.ts << 'EOF'
// ==========================================================
// DOMAIN: Auth & RBAC - Permissions & Scopes
// ==========================================================
import { Permission } from '@prisma/client';
export { Permission };
export interface Scope { warehouseId?: string; }
EOF

echo "5. Fixing token.ts (JWTPayload type issue)..."
cat > modules/auth/infrastructure/token.ts << 'EOF'
// ==========================================================
// INFRASTRUCTURE: Token Management (JWT)
// ==========================================================
import { SignJWT, jwtVerify } from 'jose';
const secret = new TextEncoder().encode(process.env.JWT_SECRET || 'dev-secret-change-me-in-production');
export interface SessionPayload {
  userId: string;
  sessionId: string;
  role: string;
  warehouseId: string | null;
  impersonatedBy?: string;
}
export async function signToken(payload: SessionPayload, expiresAt: Date): Promise<string> {
  return await new SignJWT(payload as any)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(secret);
}
export async function verifyToken(token: string): Promise<SessionPayload> {
  const { payload } = await jwtVerify(token, secret);
  return payload as unknown as SessionPayload;
}
EOF

echo "6. Unifying tRPC instance in auth module..."
cat > modules/auth/routers/trpc.ts << 'EOF'
// ==========================================================
// ROUTERS: Unified tRPC Context & Protected Procedure
// ==========================================================
import { initTRPC, TRPCError } from '@trpc/server';
import { Prisma } from '@prisma/client';
import { verifyToken, SessionPayload } from '../infrastructure/token';
import { Permission } from '../domain/permissions';
import { RBACService } from '../services/RBACService';
import { mapAuthErrorToTRPC } from '../domain/errors';
import { prisma } from '../../../lib/prisma';

export type SafeUser = Omit<Prisma.UserGetPayload<{}>, 'passwordHash'>;
export interface Context { user: SafeUser | null; session: SessionPayload | null; }

export const createContext = async (opts: any): Promise<Context> => {
  const req = opts.req;
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return { user: null, session: null };
  const token = authHeader.substring(7);
  try {
    const sessionPayload = await verifyToken(token);
    const dbSession = await prisma.session.findUnique({ where: { id: sessionPayload.sessionId } });
    if (!dbSession || dbSession.expiresAt < new Date() || dbSession.revokedAt !== null) return { user: null, session: null };
    const user = await prisma.user.findUnique({
      where: { id: sessionPayload.userId },
      select: { id: true, email: true, name: true, role: true, warehouseId: true, createdAt: true, updatedAt: true }
    });
    if (!user) return { user: null, session: null };
    return { user, session: sessionPayload };
  } catch (e) { return { user: null, session: null }; }
};

const t = initTRPC.context<Context>().create();
export const router = t.router;
export const publicProcedure = t.procedure;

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

echo "7. Rewriting server/trpc.ts to resolve dual instance conflict..."
mkdir -p server
cat > server/trpc.ts << 'EOF'
// ==========================================================
// SERVER: Unified tRPC instance re-export
// DESCRIPTION: This ensures inventory and auth modules use the exact same tRPC instance.
// ==========================================================
export { router, publicProcedure, createContext, type Context } from '../modules/auth/routers/trpc';
EOF

echo "8. Rewriting authRouter.ts with final patches..."
cat > modules/auth/routers/authRouter.ts << 'EOF'
// ==========================================================
// ROUTER: Authentication & RBAC Endpoints
// ==========================================================
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { publicProcedure, protectedProcedure } from './trpc';
import { AuthService } from '../services/AuthService';
import { signToken } from '../infrastructure/token';
import { Permission } from '../domain/permissions';
import { mapAuthErrorToTRPC } from '../domain/errors';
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

  me: protectedProcedure(Permission.USERS_READ)
    .query(({ ctx }) => {
      return {
        id: ctx.user.id, email: ctx.user.email, role: ctx.user.role,
        warehouseId: ctx.user.warehouseId, name: ctx.user.name
      };
    }),

  impersonate: protectedProcedure(Permission.ROLES_ASSIGN)
    .input(z.object({ targetUserId: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      try {
        const targetUser = await prisma.user.findUnique({ where: { id: input.targetUserId } });
        if (!targetUser) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر هدف یافت نشد' });
        const expiresAt = new Date(Date.now() + IMPERSONATION_EXPIRY_MS);
        const session = await prisma.session.create({
          data: { userId: targetUser.id, token: randomUUID(), expiresAt: expiresAt, impersonatedBy: ctx.user!.id }
        });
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
    .input(z.object({ warehouseId: z.string().uuid(), itemId: z.string().uuid(), amount: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      return { success: true, adjustedBy: ctx.user!.id };
    }),
};
EOF

echo "9. Running TypeScript check..."
npx tsc --noEmit
echo "Done! If you see no errors above, everything is fixed."
