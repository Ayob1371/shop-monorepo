import { router } from '@shop/core';
import { protectedProcedure, Permission } from '@shop/module-auth';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { FinanceService } from '../services/finance.service';
import { prisma } from '@shop/database';
import { DomainError } from '../domain/errors';

const financeService = new FinanceService(prisma);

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
  createVoucher: protectedProcedure(Permission.FINANCE_WRITE)
    .input(z.object({
      date: z.date(),
      description: z.string().optional(),
      reference: z.string().optional(),
      entries: z.array(z.object({
        accountCode: z.string(),
        debit: z.number().nonnegative(),
        credit: z.number().nonnegative(),
      })).min(2)
    }))
    .mutation(async ({ ctx, input }) => {
      // Active tenant membership is required; the service also scopes accounts to this shop.
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await financeService.createVoucher(input, ctx.user.shopId);
      } catch (error) {
        mapFinanceError(error);
      }
    }),

  getTrialBalance: protectedProcedure(Permission.FINANCE_READ)
    .query(async ({ ctx }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      return financeService.getTrialBalance(ctx.user.shopId);
    }),
});
