import { router, protectedProcedure } from '@shop/core';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { CrmService } from '../services/crm.service';
import { prisma } from '@shop/database';
import { DomainError } from '../domain/errors';

const crmService = new CrmService(prisma);

export const crmRouter = router({
  createCustomer: protectedProcedure
    .input(z.object({
      name: z.string(),
      phone: z.string(),
      email: z.string().email().optional(),
    }))
    .mutation(async ({ input }) => {
      try {
        return await crmService.createCustomer(input);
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
          message: 'An unexpected error occurred while creating the customer.',
        });
      }
    }),

  submitReview: protectedProcedure
    .input(z.object({
      customerId: z.string(),
      productId: z.string(),
      rating: z.number().min(1).max(5),
      comment: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      try {
        return await crmService.submitReview(input);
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
          message: 'An unexpected error occurred while submitting the review.',
        });
      }
    }),
});
