import { router, protectedProcedure } from '@shop/core';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { CrmService } from '../services/crm.service';
import { prisma } from '@shop/database';
import { DomainError } from '../domain/errors';

const crmService = new CrmService(prisma);

// نگاشت خطاهای دامنه به کدهای صحیح tRPC
function mapCrmError(err: unknown): never {
  if (err instanceof TRPCError) throw err;
  if (err instanceof DomainError) {
    const code =
      err.code === 'CUSTOMER_NOT_FOUND' || err.code === 'PRODUCT_NOT_FOUND'
        ? 'NOT_FOUND'
        : err.code === 'DUPLICATE_REVIEW' || err.code === 'DUPLICATE_PHONE'
          ? 'CONFLICT'
          : 'BAD_REQUEST';
    throw new TRPCError({ code, message: err.message });
  }
  throw err;
}

export const crmRouter = router({
  createCustomer: protectedProcedure
    .input(z.object({
      name: z.string(),
      phone: z.string(),
      email: z.string().email().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await crmService.createCustomer(input, ctx.user.shopId);
      } catch (error) {
        mapCrmError(error);
      }
    }),

  submitReview: protectedProcedure
    .input(z.object({
      customerId: z.string(),
      productId: z.string(),
      rating: z.number().min(1).max(5),
      comment: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await crmService.submitReview(input, ctx.user.shopId);
      } catch (error) {
        mapCrmError(error);
      }
    }),
});
