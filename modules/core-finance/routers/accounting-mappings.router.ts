import { TRPCError } from '@trpc/server';
import { scopedProcedure, router } from '@shop/core';
import { prisma } from '@shop/database';
import { z } from 'zod';
import { DomainError } from '../domain/errors';
import { ACCOUNTING_ACCOUNT_ROLES, ShopAccountingAccountMappingService } from '../services/shop-accounting-account-mapping.service';

const service = new ShopAccountingAccountMappingService(prisma);
const roleSchema = z.enum([
  'CASH_ON_HAND', 'BANK', 'PAYMENT_GATEWAY_CLEARING', 'ACCOUNTS_RECEIVABLE',
  'INVENTORY', 'SALES_REVENUE', 'SALES_RETURNS', 'SALES_DISCOUNTS',
  'TAX_PAYABLE', 'COST_OF_GOODS_SOLD', 'DELIVERY_EXPENSE', 'PAYMENT_PROCESSING_FEES',
]);

function shopIdOrThrow(shopId: string | null): string {
  if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
  return shopId;
}

function mapError(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  if (error instanceof DomainError) {
    const code = error.code === 'ACCOUNTING_MAPPING_MISSING' || error.code === 'ACCOUNTING_MAPPING_STALE'
      ? 'PRECONDITION_FAILED'
      : error.code === 'INVALID_ACCOUNTING_MAPPING_TARGET' ? 'BAD_REQUEST' : 'BAD_REQUEST';
    throw new TRPCError({ code, message: error.message });
  }
  throw error;
}

export const accountingMappingsRouter = router({
  roles: scopedProcedure('finance:accounts:read')
    .query(() => ACCOUNTING_ACCOUNT_ROLES),

  list: scopedProcedure('finance:accounts:read')
    .query(async ({ ctx }) => service.list(shopIdOrThrow(ctx.user.shopId))),

  set: scopedProcedure('finance:accounts:manage')
    .input(z.object({ role: roleSchema, chartOfAccountId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try { return await service.set(shopIdOrThrow(ctx.user.shopId), input.role, input.chartOfAccountId); }
      catch (error) { mapError(error); }
    }),

  clear: scopedProcedure('finance:accounts:manage')
    .input(z.object({ role: roleSchema }))
    .mutation(async ({ ctx, input }) => {
      try { return await service.clear(shopIdOrThrow(ctx.user.shopId), input.role); }
      catch (error) { mapError(error); }
    }),
});
