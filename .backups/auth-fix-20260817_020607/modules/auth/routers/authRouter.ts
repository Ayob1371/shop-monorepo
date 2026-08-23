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
import { prisma } from '@shop/database';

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
