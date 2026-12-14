import { TRPCError } from "@trpc/server";
import { AmountUnit } from '@prisma/client';
import { z } from 'zod';
import { router, publicProcedure, authedProcedure } from './trpc';
import { orderService } from '../services/OrderService';
import { reservationService } from '../services/ReservationService';
import { shiftService } from '../services/ShiftService';
import { DomainError } from '../domain/errors';

// نگاشت خطاهای دامنه (statusCode معتبر) به کدهای tRPC —
// بدون این، هر DomainError به 500 تبدیل می‌شد.
function mapDomainError(err: unknown): never {
  if (err instanceof TRPCError) throw err;
  if (err instanceof DomainError) {
    const code = err.statusCode === 400 ? 'BAD_REQUEST'
      : err.statusCode === 403 ? 'FORBIDDEN'
      : err.statusCode === 404 ? 'NOT_FOUND'
      : err.statusCode === 409 ? 'CONFLICT'
      : 'INTERNAL_SERVER_ERROR';
    throw new TRPCError({ code, message: err.message });
  }
  throw err;
}

export const ordersRouter = router({
  calculateTotals: publicProcedure
    .input(z.object({
      shiftId: z.string(),
      tableId: z.string().optional(),
      items: z.array(z.object({
        productId: z.string(),
        quantity: z.number().min(1).positive(),
        unitPrice: z.number().min(0),
        discount: z.number().min(0).default(0),
        notes: z.string().optional(),
      })).refine(items => items.every(i => i.discount <= i.quantity * i.unitPrice), {
        message: "Discount cannot exceed total item price"
      }),
    }))
    .mutation(async ({ input }) => {
      const totals = orderService.calculateCartTotals(input.items);
      return { success: true, totals };
    }),

  finalizeOrder: authedProcedure
    .input(z.object({ orderId: z.string() }))
    .mutation(async ({ input, ctx }) => {
      // پاس دادن ctx.user.id برای بررسی IDOR
      try {
        if (!ctx.user.shopId) { throw new TRPCError({ code: "FORBIDDEN", message: "User is not associated with a shop." }); }
        return await orderService.finalizeOrder(ctx.user.shopId, input.orderId, ctx.user.id);
      } catch (err) { mapDomainError(err); }
    }),

  createReservation: authedProcedure
    .input(z.object({
      tableId: z.string(),
      customerId: z.string(),
      startTime: z.date(),
      durationHours: z.number().min(1).max(8).positive(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (!ctx.user.shopId) { throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' }); }
      try {
        return await reservationService.createReservation(input, ctx.user.shopId);
      } catch (err) { mapDomainError(err); }
    }),

  openShift: authedProcedure
    .input(z.object({
      openingFloat: z.number().int().nonnegative().safe(),
      amountUnit: z.nativeEnum(AmountUnit),
    }))
    .mutation(async ({ input, ctx }) => {
      if (!ctx.user.shopId) { throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' }); }
      try {
        return await shiftService.openShift(ctx.user.shopId, ctx.user.id, input.openingFloat, input.amountUnit);
      } catch (err) { mapDomainError(err); }
    }),

  closeShift: authedProcedure
    .input(z.object({
      shiftId: z.string(),
      closingFloat: z.number().int().nonnegative().safe(),
      amountUnit: z.nativeEnum(AmountUnit),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        if (!ctx.user.shopId) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
        }
        return await shiftService.closeShift(ctx.user.shopId, input.shiftId, ctx.user.id, input.closingFloat, input.amountUnit);
      } catch (err) { mapDomainError(err); }
    }),

  applyManualDiscount: authedProcedure
    .input(z.object({
      orderId: z.string(),
      amount: z.number().positive(),
    }))
    .mutation(async ({ input, ctx }) => {
      // متد applyDiscount خودش درون تراکنش، لاگ تقلب را ثبت می‌کند
      try {
        if (!ctx.user.shopId) { throw new TRPCError({ code: "FORBIDDEN", message: "User is not associated with a shop." }); }
        await orderService.applyDiscount(ctx.user.shopId, input.orderId, ctx.user.id, input.amount);
        return { success: true, message: 'Discount applied and logged for audit atomically.' };
      } catch (err) { mapDomainError(err); }
    }),
});
