import { TRPCError } from '@trpc/server';
import { scopedProcedure, router } from '@shop/core';
import { prisma } from '@shop/database';
import { z } from 'zod';
import { AmountUnit, PaymentMethod } from '@prisma/client';
import { PaymentsService } from '../services/payments.service';
import { PaymentDomainError } from '../domain/errors';

const paymentsService = new PaymentsService(prisma);

function requireShopId(shopId: string | null): string {
  if (!shopId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
  }
  return shopId;
}

function mapPaymentError(error: unknown): never {
  if (error instanceof PaymentDomainError) {
    const code = error.code === 'PAYMENT_NOT_FOUND' ||
      error.code === 'FINANCIAL_ACCOUNT_NOT_FOUND' ||
      error.code === 'ORDER_NOT_FOUND'
      ? 'NOT_FOUND'
      : error.code === 'IDEMPOTENCY_CONFLICT'
        ? 'CONFLICT'
        : 'BAD_REQUEST';
    throw new TRPCError({ code, message: error.message });
  }
  if (error instanceof TRPCError) throw error;
  throw error;
}

const amountSchema = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/);

export const paymentsRouter = router({
  createIntent: scopedProcedure('payments:create')
    .input(z.object({
      method: z.nativeEnum(PaymentMethod),
      amount: amountSchema,
      currencyCode: z.string().regex(/^[A-Za-z]{3}$/).transform(value => value.toUpperCase()),
      amountUnit: z.nativeEnum(AmountUnit).nullable().optional(),
      financialAccountId: z.string().min(1),
      orderId: z.string().optional(),
      provider: z.string().trim().min(1).optional(),
      description: z.string().max(500).optional(),
      idempotencyKey: z.string().trim().min(8).max(128),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await paymentsService.createIntent(
          requireShopId(ctx.user.shopId),
          ctx.user.id,
          input,
        );
      } catch (error) {
        mapPaymentError(error);
      }
    }),

  captureManual: scopedProcedure('payments:create')
    .input(z.object({ paymentId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await paymentsService.captureManual(
          requireShopId(ctx.user.shopId),
          input.paymentId,
          ctx.user.id,
        );
      } catch (error) {
        mapPaymentError(error);
      }
    }),

  requestRefund: scopedProcedure('payments:refund')
    .input(z.object({
      paymentId: z.string().min(1),
      amount: amountSchema,
      reason: z.string().trim().min(3).max(500),
      idempotencyKey: z.string().trim().min(8).max(128),
      allocations: z.array(z.object({
        paymentAllocationId: z.string().min(1),
        amount: amountSchema,
      })).max(100).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await paymentsService.requestRefund(
          requireShopId(ctx.user.shopId),
          ctx.user.id,
          input.paymentId,
          input.amount,
          input.reason,
          input.idempotencyKey,
          input.allocations,
        );
      } catch (error) {
        mapPaymentError(error);
      }
    }),


  completeRefund: scopedProcedure('payments:refund')
    .input(z.object({ refundId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await paymentsService.completeRefund(
          requireShopId(ctx.user.shopId),
          input.refundId,
          ctx.user.id,
        );
      } catch (error) {
        mapPaymentError(error);
      }
    }),

  getById: scopedProcedure('payments:read')
    .input(z.object({ paymentId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      try {
        return await paymentsService.getById(
          requireShopId(ctx.user.shopId),
          input.paymentId,
        );
      } catch (error) {
        mapPaymentError(error);
      }
    }),
});
