import { router, scopedProcedure } from '@shop/core';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { prisma } from '@shop/database';
import { FinanceService } from '../services/finance.service';
import { ShopAccountingSettingsService } from '../services/shop-accounting-settings.service';
import { DomainError } from '../domain/errors';

const financeService = new FinanceService(prisma);
const accountingSettingsService = new ShopAccountingSettingsService(prisma);

function requireShopId(shopId: string | null): string {
  if (!shopId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
  }
  return shopId;
}

// نگاشت خطاهای دامنه به کدهای صحیح tRPC — قبلاً همه BAD_REQUEST یا 500 بودند
function mapFinanceError(err: unknown): never {
  if (err instanceof TRPCError) throw err;
  if (err instanceof DomainError) {
    const code =
      err.code === 'ACCOUNT_NOT_FOUND'
        ? 'NOT_FOUND'
        : err.code === 'DUPLICATE_VOUCHER'
          ? 'CONFLICT'
          : 'BAD_REQUEST';
    throw new TRPCError({ code, message: err.message });
  }
  throw err;
}

export const financeRouter = router({
  createVoucher: scopedProcedure('finance:accounts:manage')
    .input(z.object({
      date: z.date(),
      amountUnit: z.enum(['RIAL', 'TOMAN']),
      description: z.string().optional(),
      reference: z.string().optional(),
      entries: z.array(z.object({
        accountCode: z.string(),
        debit: z.number().int().nonnegative().safe(),
        credit: z.number().int().nonnegative().safe(),
      })).min(2)
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await financeService.createVoucher(input, requireShopId(ctx.user.shopId), ctx.user.id);
      } catch (error) {
        mapFinanceError(error);
      }
    }),

  postVoucher: scopedProcedure('finance:accounts:manage')
    .input(z.object({ voucherId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await financeService.postVoucher(input.voucherId, requireShopId(ctx.user.shopId), ctx.user.id);
      } catch (error) {
        mapFinanceError(error);
      }
    }),

  getDraftVouchers: scopedProcedure('finance:accounts:read')
    .query(async ({ ctx }) => financeService.getDraftVouchers(requireShopId(ctx.user.shopId))),

  getPostingAccounts: scopedProcedure('finance:accounts:read')
    .query(async ({ ctx }) => financeService.getPostingAccounts(requireShopId(ctx.user.shopId))),

  getTrialBalance: scopedProcedure('finance:accounts:read')
    .query(async ({ ctx }) => financeService.getTrialBalance(requireShopId(ctx.user.shopId))),

  settings: router({
    getAmountUnit: scopedProcedure('finance:settings:read')
      .query(async ({ ctx }) => ({
        defaultAmountUnit: await accountingSettingsService.getDefaultAmountUnit(
          requireShopId(ctx.user.shopId),
        ),
      })),

    setAmountUnit: scopedProcedure('finance:settings:manage')
      .input(z.object({ amountUnit: z.enum(['RIAL', 'TOMAN']) }))
      .mutation(async ({ ctx, input }) =>
        accountingSettingsService.setDefaultAmountUnit(
          requireShopId(ctx.user.shopId),
          ctx.user.id,
          input.amountUnit,
        ),
      ),
  }),
});
