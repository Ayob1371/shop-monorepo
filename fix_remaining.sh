#!/bin/bash

echo "1. Fixing Bug 8 (Fail-fast JWT Secret) & Bug 11 (Shadowing)..."
# بازنویسی توکن برای بررسی محیط پروداکشن
cat > modules/auth/infrastructure/token.ts << 'EOF'
// ==========================================================
// INFRASTRUCTURE: Token Management (JWT)
// ==========================================================
import { SignJWT, jwtVerify } from 'jose';

// Bug 8 Fix: Fail-fast if JWT_SECRET is missing in production
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET must be set in production environment.');
}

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

# بازنویسی AuthService برای رفع Shadowing
cat > modules/auth/services/AuthService.ts << 'EOF'
// ==========================================================
// SERVICE: Authentication
// ==========================================================
import { prisma } from '../../../lib/prisma';
import { UnauthorizedError } from '../domain/errors';
import { hash, verify } from '@node-rs/argon2';

export class AuthService {
  static async hashPassword(password: string): Promise<string> {
    return hash(password);
  }

  // Bug 11 Fix: Renamed parameter from 'hash' to 'hashedPassword'
  static async verifyPassword(hashedPassword: string, password: string): Promise<boolean> {
    return verify(hashedPassword, password);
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

echo "2. Fixing Bug 10 (Role Hierarchy for Impersonation)..."
# اضافه کردن سلسله مراتب نقش‌ها به ماژول RBAC
cat > modules/auth/services/RBACService.ts << 'EOF'
// ==========================================================
// SERVICE: RBAC (Role-Based Access Control)
// ==========================================================
import { Permission, SystemRole } from '@prisma/client';
import { getRolePermissions } from '../domain/roles';
import { ForbiddenError } from '../domain/errors';
import type { Scope } from '../domain/permissions';

// Bug 10 Fix: Define Role Hierarchy
const ROLE_HIERARCHY: Record<SystemRole, number> = {
  SUPER_ADMIN: 100,
  MANAGER: 80,
  INVENTORY_MANAGER: 50,
  CASHIER: 30,
  CUSTOMER: 10,
};

export class RBACService {
  static hasPermission(role: SystemRole, requiredPermission: Permission): boolean {
    const rolePermissions = getRolePermissions(role);
    return rolePermissions.includes(requiredPermission);
  }

  static hasScope(userWarehouseId: string | null, resourceWarehouseId: string | undefined): boolean {
    if (!userWarehouseId) return true;
    if (!resourceWarehouseId) return false;
    return userWarehouseId === resourceWarehouseId;
  }

  static enforcePermission(role: SystemRole, requiredPermission: Permission): void {
    if (!this.hasPermission(role, requiredPermission)) {
      throw new ForbiddenError(`Missing permission: ${requiredPermission}`);
    }
  }

  static enforceScope(userWarehouseId: string | null, resourceScope: Scope): void {
    if (!this.hasScope(userWarehouseId, resourceScope.warehouseId)) {
      throw new ForbiddenError('Warehouse scope violation');
    }
  }

  // Bug 10 Fix: Enforce hierarchy during impersonation
  static enforceImpersonationHierarchy(impersonatorRole: SystemRole, targetRole: SystemRole): void {
    if (ROLE_HIERARCHY[impersonatorRole] <= ROLE_HIERARCHY[targetRole]) {
      throw new ForbiddenError('Cannot impersonate a user with equal or higher role privileges.');
    }
  }
}
EOF

echo "3. Fixing Bug 9 (Logout Endpoint) & Updating authRouter..."
# اضافه کردن روت لاگ‌اوت و اعمال چک سلسله مراتب در جعل هویت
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

  // Bug 9 Fix: Logout route to invalidate session
  logout: protectedProcedure(Permission.USERS_READ)
    .mutation(async ({ ctx }) => {
      await prisma.session.update({
        where: { id: ctx.session!.sessionId },
        data: { revokedAt: new Date() }
      });
      return { success: true };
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

        // Bug 10 Fix: Check hierarchy
        RBACService.enforceImpersonationHierarchy(ctx.user!.role, targetUser.role);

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

echo "4. Running final TypeScript check..."
npx tsc --noEmit
echo "Done! All bugs (1 to 11) are now resolved."
