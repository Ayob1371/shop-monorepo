import { router, scopedProcedure } from '@shop/core';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { AnalyticsService } from '../services/analytics.service';
import { prisma } from '@shop/database';
import { DomainError, InvalidDateRangeError } from '../domain/errors';

const analyticsService = new AnalyticsService(prisma);

// نگاشت خطاهای دامنه — قبلاً هر خطای ناشناخته‌ای 500 می‌شد
function mapAnalyticsError(err: unknown): never {
  if (err instanceof TRPCError) throw err;
  if (err instanceof InvalidDateRangeError) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
  }
  if (err instanceof DomainError) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
  }
  throw err;
}

export const analyticsRouter = router({
  getSalesAnalytics: scopedProcedure('analytics:read')
    .input(z.object({ startDate: z.date(), endDate: z.date() }))
    .query(async ({ ctx, input }) => {
      // NOTE: مدل‌های مرتبط shopId دارند — گزارش بدون فروشگاه معنا ندارد
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await analyticsService.getSalesAnalytics(input, ctx.user.shopId);
      } catch (error) {
        mapAnalyticsError(error);
      }
    }),

  getShiftPerformance: scopedProcedure('analytics:read')
    .input(z.object({ startDate: z.date(), endDate: z.date() }))
    .query(async ({ ctx, input }) => {
      // NOTE: مدل Shift هنوز shopId ندارد (فاز اسکیما) — این گزارش سراسری است
      // و نباید در دسترس مستأجرهای واقعی قرار گیرد؛ محدودیت Permission در فاز بعد
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await analyticsService.getShiftPerformance(input);
      } catch (error) {
        mapAnalyticsError(error);
      }
    }),

  getTopProducts: scopedProcedure('analytics:read')
    .input(z.object({
      startDate: z.date(),
      endDate: z.date(),
      limit: z.number().min(1).max(20).optional()
    }))
    .query(async ({ ctx, input }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await analyticsService.getTopProducts({
          startDate: input.startDate,
          endDate: input.endDate
        }, input.limit, ctx.user.shopId);
      } catch (error) {
        mapAnalyticsError(error);
      }
    }),
});
