import { TRPCError } from '@trpc/server';
import { scopedProcedure, router } from '@shop/core';
import { prisma } from '@shop/database';
import { FinancialAccountKind } from '@prisma/client';
import { z } from 'zod';
import { DomainError } from '../domain/errors';
import { FinancialAccountsService } from '../services/financial-accounts.service';

const service = new FinancialAccountsService(prisma);

function shopIdOrThrow(shopId: string | null): string {
  if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
  return shopId;
}

function mapError(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  if (error instanceof DomainError) {
    const code = error.code === 'FINANCIAL_ACCOUNT_NOT_FOUND' || error.code === 'CHART_ACCOUNT_NOT_FOUND'
      ? 'NOT_FOUND'
      : error.code === 'FINANCIAL_ACCOUNT_CONFLICT' ? 'CONFLICT' : 'BAD_REQUEST';
    throw new TRPCError({ code, message: error.message });
  }
  throw error;
}

export const financialAccountsRouter = router({
  list: scopedProcedure('finance:accounts:read')
    .input(z.object({ includeInactive: z.boolean().optional().default(false) }).optional())
    .query(async ({ ctx, input }) => service.list(shopIdOrThrow(ctx.user.shopId), input?.includeInactive ?? false)),

  create: scopedProcedure('finance:accounts:manage')
    .input(z.object({
      code: z.string().trim().min(2).max(32),
      name: z.string().trim().min(1).max(120),
      kind: z.nativeEnum(FinancialAccountKind),
      currencyCode: z.string().regex(/^[A-Za-z]{3}$/).transform(value => value.toUpperCase()),
      chartOfAccountId: z.string().min(1).optional(),
      isDefault: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      try { return await service.create(shopIdOrThrow(ctx.user.shopId), input); }
      catch (error) { mapError(error); }
    }),

  deactivate: scopedProcedure('finance:accounts:manage')
    .input(z.object({ accountId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try { return await service.deactivate(shopIdOrThrow(ctx.user.shopId), input.accountId); }
      catch (error) { mapError(error); }
    }),
});
