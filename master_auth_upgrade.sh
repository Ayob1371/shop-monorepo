#!/bin/bash

echo "1. Patching Prisma Schema for tokenVersion, warehouseIds, and actorId..."
node -e "
const fs = require('fs');
let s = fs.readFileSync('prisma/schema.prisma', 'utf8');

// Add tokenVersion to User if not exists
if (!s.includes('tokenVersion')) {
  s = s.replace(/(passwordHash\s+String\s*\n)/, '\$1  tokenVersion  Int         @default(1)\n');
}

// Replace single warehouseId with warehouseIds array in User
if (s.includes('warehouseId  String?')) {
  s = s.replace(/warehouseId\s+String\?/, 'warehouseIds  String[]');
  // Remove the old index if it exists
  s = s.replace(/@@index\(\[warehouseId\]\)/, '');
}

// Add actorId to Session if not exists
if (!s.includes('actorId        String?')) {
  s = s.replace(/(revokedAt\s+DateTime\?\s*\n)/, '\$1  actorId        String?   // The actual Manager ID if impersonated\n');
}

// Add actorId to AuditLog if not exists
if (!s.includes('actorId   String?')) {
  s = s.replace(/(id\s+String\s+@id\s+@default\(cuid\(\)\)\s*\n)/', '\$1  actorId   String?   // The actual user performing the action\n');
  s = s.replace(/(@@index\(\[createdAt\]\)\s*\n)/, '\$1  @@index([actorId])\n');
}

fs.writeFileSync('prisma/schema.prisma', s);
console.log('Schema patched successfully!');
"

echo "2. Syncing Database..."
npx prisma db push

echo "3. Rewriting Domain Layer..."
mkdir -p modules/auth/domain

cat > modules/auth/domain/constants.ts << 'EOF'
export const SESSION_EXPIRY_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
export const IMPERSONATION_EXPIRY_MS = 1000 * 60 * 60 * 1; // 1 hour

// Tuned for Termux to prevent CPU blocking
export const ARGON2_CONFIG = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};
EOF

cat > modules/auth/domain/permissions.ts << 'EOF'
import { Permission } from '@prisma/client';
export type { Permission };
export { Permission };

export interface Scope {
  warehouseId?: string;
}
EOF

cat > modules/auth/domain/roles.ts << 'EOF'
import { SystemRole, Permission } from '@prisma/client';

const ALL_PERMISSIONS = Object.values(Permission);

const ROLE_PERMISSION_MATRIX: Record<SystemRole, Permission[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  MANAGER: ALL_PERMISSIONS,
  INVENTORY_MANAGER: [Permission.INVENTORY_READ, Permission.INVENTORY_ADJUST, Permission.INVENTORY_MANAGE_SUPPLIER],
  CASHIER: [Permission.INVENTORY_READ, Permission.ORDERS_CREATE],
  CUSTOMER: [],
};

export function getRolePermissions(role: SystemRole): Set<Permission> {
  return new Set(ROLE_PERMISSION_MATRIX[role] ?? []);
}
EOF

cat > modules/auth/domain/errors.ts << 'EOF'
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

export function mapAuthErrorToTRPC(error: unknown): TRPCError {
  if (error instanceof UnauthorizedError) return new TRPCError({ code: 'UNAUTHORIZED', message: error.message });
  if (error instanceof ForbiddenError) return new TRPCError({ code: 'FORBIDDEN', message: error.message });
  return new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'خطای داخلی سرور' });
}
EOF

echo "4. Rewriting Infrastructure & Services..."
mkdir -p modules/auth/infrastructure modules/auth/services

cat > modules/auth/infrastructure/token.ts << 'EOF'
import { SignJWT, jwtVerify } from 'jose';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET must be set in production environment.');
}

const secret = new TextEncoder().encode(process.env.JWT_SECRET || 'dev-secret-change-me-in-production');

export interface SessionPayload {
  userId: string;
  sessionId: string;
  role: string;
  warehouseIds: string[];
  tokenVersion: number;
  actorId?: string; // Present if impersonating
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

cat > modules/auth/services/AuthService.ts << 'EOF'
import { prisma } from '../../../lib/prisma';
import { UnauthorizedError } from '../domain/errors';
import { hash, verify } from '@node-rs/argon2';
import { ARGON2_CONFIG } from '../domain/constants';

export class AuthService {
  static async hashPassword(password: string): Promise<string> {
    return hash(password, ARGON2_CONFIG);
  }

  static async verifyPassword(hashedPassword: string, password: string): Promise<boolean> {
    return verify(hashedPassword, password, ARGON2_CONFIG);
  }

  static async validateUser(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new UnauthorizedError('Invalid credentials');

    const valid = await this.verifyPassword(user.passwordHash, password);
    if (!valid) throw new UnauthorizedError('Invalid credentials');

    return user;
  }
}
EOF

cat > modules/auth/services/RBACService.ts << 'EOF'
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

export class RBACService {
  static hasPermission(role: SystemRole, requiredPermission: Permission): boolean {
    return getRolePermissions(role).has(requiredPermission);
  }

  // Now checks array of allowed warehouses
  static hasScope(userWarehouseIds: string[], resourceWarehouseId: string | undefined): boolean {
    if (userWarehouseIds.length === 0) return false;
    if (!resourceWarehouseId) return false; // Must specify a warehouse
    return userWarehouseIds.includes(resourceWarehouseId);
  }

  static enforcePermission(role: SystemRole, requiredPermission: Permission): void {
    if (!this.hasPermission(role, requiredPermission)) {
      throw new ForbiddenError(`Missing permission: ${requiredPermission}`);
    }
  }

  static enforceScope(userWarehouseIds: string[], resourceScope: Scope): void {
    if (!this.hasScope(userWarehouseIds, resourceScope.warehouseId)) {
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

echo "5. Rewriting Routers (tRPC & AuthRouter)..."
mkdir -p modules/auth/routers

cat > modules/auth/routers/trpc.ts << 'EOF'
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

export const createContext = async (opts: any): Promise<Context> => {
  const req = opts.req;
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return { user: null, session: null };
  
  const token = authHeader.substring(7);
  try {
    const sessionPayload = await verifyToken(token);
    
    // 1. Verify Session exists and is not revoked
    const dbSession = await prisma.session.findUnique({ where: { id: sessionPayload.sessionId } });
    if (!dbSession || dbSession.expiresAt < new Date() || dbSession.revokedAt !== null) {
      return { user: null, session: null };
    }
    
    // 2. Fetch User
    const user = await prisma.user.findUnique({
      where: { id: sessionPayload.userId },
      select: { id: true, email: true, name: true, role: true, warehouseIds: true, tokenVersion: true, createdAt: true, updatedAt: true }
    });
    if (!user) return { user: null, session: null };
    
    // 3. Verify Token Version (Instant invalidation on password reset)
    if (user.tokenVersion !== sessionPayload.tokenVersion) {
      return { user: null, session: null };
    }

    return { user, session: sessionPayload };
  } catch (e) { return { user: null, session: null }; }
};

const t = initTRPC.context<Context>().create({ transformer: superjson });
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
        RBACService.enforceScope(ctx.user.warehouseIds, resourceScope);
      }
    } catch (e) { throw mapAuthErrorToTRPC(e); }
    return next({ ctx: { ...ctx, user: ctx.user, session: ctx.session } });
  });
}
EOF

cat > modules/auth/routers/authRouter.ts << 'EOF'
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { publicProcedure, protectedProcedure } from './trpc';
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
          warehouseIds: user.warehouseIds, 
          tokenVersion: user.tokenVersion 
        }, expiresAt);
        return { token: jwt, user: { id: user.id, email: user.email, role: user.role, warehouseIds: user.warehouseIds } };
      } catch (e) { throw mapAuthErrorToTRPC(e); }
    }),

  logout: protectedProcedure(Permission.USERS_READ)
    .mutation(async ({ ctx }) => {
      await prisma.session.update({ where: { id: ctx.session!.sessionId }, data: { revokedAt: new Date() } });
      return { success: true };
    }),

  me: protectedProcedure(Permission.USERS_READ)
    .query(({ ctx }) => {
      return { id: ctx.user.id, email: ctx.user.email, role: ctx.user.role, warehouseIds: ctx.user.warehouseIds, name: ctx.user.name };
    }),

  impersonate: protectedProcedure(Permission.ROLES_ASSIGN)
    .input(z.object({ targetUserId: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      try {
        const targetUser = await prisma.user.findUnique({ where: { id: input.targetUserId } });
        if (!targetUser) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر هدف یافت نشد' });
        
        RBACService.enforceImpersonationHierarchy(ctx.user!.role, targetUser.role);
        
        const expiresAt = new Date(Date.now() + IMPERSONATION_EXPIRY_MS);
        const session = await prisma.session.create({ 
          data: { userId: targetUser.id, token: randomUUID(), expiresAt, actorId: ctx.user!.id } 
        });
        
        return await signToken({ 
          userId: targetUser.id, 
          sessionId: session.id, 
          role: targetUser.role, 
          warehouseIds: targetUser.warehouseIds, 
          tokenVersion: targetUser.tokenVersion,
          actorId: ctx.user!.id 
        }, expiresAt);
      } catch (e) { throw mapAuthErrorToTRPC(e); }
    }),

  adjustStock: protectedProcedure(Permission.INVENTORY_ADJUST, (input: { warehouseId: string }, ctx) => ({ warehouseId: input.warehouseId }))
    .input(z.object({ warehouseId: z.string().uuid(), itemId: z.string().uuid(), amount: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      return { success: true, adjustedBy: ctx.session?.actorId || ctx.user!.id };
    }),
};
EOF

echo "6. Rewriting Facade & Server files..."
cat > modules/auth/index.ts << 'EOF'
export { authRouter } from './routers/authRouter';
export { protectedProcedure } from './routers/trpc';
export type { Context } from './routers/trpc';
export type { Permission } from './domain/permissions';
export { RBACService } from './services/RBACService';
export { AuthService } from './services/AuthService';
EOF

cat > server/trpc.ts << 'EOF'
export { router, publicProcedure, createContext, type Context } from '../modules/auth/routers/trpc';
EOF

cat > server/router.ts << 'EOF'
import { router } from './trpc';
import { authRouter } from '../modules/auth';
import { inventoryRouter } from '../modules/inventory/router';

export const appRouter = router({
  auth: authRouter,
  inventory: inventoryRouter,
});

export type AppRouter = typeof appRouter;
EOF

echo "7. Running TypeScript check..."
npx tsc --noEmit
echo "Done! The system is fully upgraded to V2."
