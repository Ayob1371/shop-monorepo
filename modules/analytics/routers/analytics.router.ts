import { router, scopedProcedure } from '@shop/core';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { AnalyticsService } from '../services/analytics.service';
import { prisma } from '@shop/database';
import { InvalidDateRangeError } from '../domain/errors';

const analyticsService = new AnalyticsService(prisma);

export const analyticsRouter = router({
  getSalesAnalytics: scopedProcedure('analytics:read')
    .input(z.object({ startDate: z.date(), endDate: z.date() }))
    .query(async ({ input }) => {
      try {
        return await analyticsService.getSalesAnalytics(input);
      } catch (error) {
        if (error instanceof InvalidDateRangeError) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        }
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'An error occurred while fetching sales analytics.' });
      }
    }),

  getShiftPerformance: scopedProcedure('analytics:read')
    .input(z.object({ startDate: z.date(), endDate: z.date() }))
    .query(async ({ input }) => {
      try {
        return await analyticsService.getShiftPerformance(input);
      } catch (error) {
        if (error instanceof InvalidDateRangeError) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        }
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'An error occurred while fetching shift performance.' });
      }
    }),

  getTopProducts: scopedProcedure('analytics:read')
    .input(z.object({ 
      startDate: z.date(), 
      endDate: z.date(), 
      limit: z.number().min(1).max(20).optional() 
    }))
    .query(async ({ input }) => {
      try {
        return await analyticsService.getTopProducts({ 
          startDate: input.startDate, 
          endDate: input.endDate 
        }, input.limit);
      } catch (error) {
        if (error instanceof InvalidDateRangeError) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        }
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'An error occurred while fetching top products.' });
      }
    }),
});
