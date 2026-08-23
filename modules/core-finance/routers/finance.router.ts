import { router, protectedProcedure } from '@shop/core';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { FinanceService } from '../services/finance.service';
import { prisma } from '@shop/database';
import { DomainError } from '../domain/errors';

const financeService = new FinanceService(prisma);

export const financeRouter = router({
  createVoucher: protectedProcedure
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
    .mutation(async ({ input }) => {
      try {
        return await financeService.createVoucher(input);
      } catch (error) {
        if (error instanceof DomainError) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: error.message,
            cause: error.code,
          });
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred while processing the voucher.',
        });
      }
    }),

  getTrialBalance: protectedProcedure
    .query(async () => {
      return financeService.getTrialBalance();
    }),
});
