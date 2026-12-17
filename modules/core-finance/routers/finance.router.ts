import { router, scopedProcedure } from '@shop/core';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { prisma } from '@shop/database';
import { FinanceService } from '../services/finance.service';
import { ShopAccountingSettingsService } from '../services/shop-accounting-settings.service';
import { OrderSaleAccountingService } from '../services/order-sale-accounting.service';
import { PaymentSettlementAccountingService } from '../services/payment-settlement-accounting.service';
import { RefundSettlementAccountingService } from '../services/refund-settlement-accounting.service';
import { SalesReturnRequestService } from '../services/sales-return-request.service';
import { DomainError } from '../domain/errors';

const financeService = new FinanceService(prisma);
const accountingSettingsService = new ShopAccountingSettingsService(prisma);
const orderSaleAccountingService = new OrderSaleAccountingService(prisma);
const paymentSettlementAccountingService = new PaymentSettlementAccountingService(prisma);
const refundSettlementAccountingService = new RefundSettlementAccountingService(prisma);
const salesReturnRequestService = new SalesReturnRequestService(prisma);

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
      err.code === 'SALES_RETURN_IDEMPOTENCY_CONFLICT' || err.code === 'SALES_RETURN_RECEIPT_CONFLICT'
        ? 'CONFLICT'
        : err.code === 'SALES_RETURN_ORDER_NOT_FOUND'
          ? 'NOT_FOUND'
          : err.code === 'ACCOUNT_NOT_FOUND' || err.code === 'SALE_EVENT_NOT_FOUND' || err.code === 'REFUND_NOT_FOUND'
        ? 'NOT_FOUND'
        : err.code === 'DUPLICATE_VOUCHER' || err.code === 'VOUCHER_IDEMPOTENCY_CONFLICT'
          ? 'CONFLICT'
          : err.code === 'ACCOUNTING_MAPPING_MISSING' || err.code === 'ACCOUNTING_MAPPING_STALE' || err.code === 'PAYMENT_LEDGER_MAPPING_MISSING'
            ? 'PRECONDITION_FAILED'
            : err.code === 'SALE_EVENT_FORBIDDEN'
              ? 'FORBIDDEN'
              : 'BAD_REQUEST';
    throw new TRPCError({ code, message: err.message });
  }
  throw err;
}

export const financeRouter = router({
  listFiscalYears: scopedProcedure('finance:accounts:read')
    .query(async ({ ctx }) => financeService.listFiscalYears(requireShopId(ctx.user.shopId))),

  createFiscalYear: scopedProcedure('finance:accounts:manage')
    .input(z.object({
      code: z.string().trim().min(1).max(32),
      name: z.string().trim().min(1).max(100),
      startsOn: z.date(),
      endsOn: z.date(),
      periods: z.array(z.object({
        periodNo: z.number().int().positive(),
        name: z.string().trim().min(1).max(100),
        startsOn: z.date(),
        endsOn: z.date(),
      })).min(1).max(24),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await financeService.createFiscalYear(input, requireShopId(ctx.user.shopId));
      } catch (error) { mapFinanceError(error); }
    }),

  setFiscalYearStatus: scopedProcedure('finance:accounts:manage')
    .input(z.object({ fiscalYearId: z.string().min(1), status: z.enum(['OPEN', 'CLOSED']) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await financeService.setFiscalYearStatus(
          requireShopId(ctx.user.shopId), input.fiscalYearId, ctx.user.id, input.status,
        );
      } catch (error) { mapFinanceError(error); }
    }),

  setFiscalPeriodStatus: scopedProcedure('finance:accounts:manage')
    .input(z.object({ periodId: z.string().min(1), status: z.enum(['OPEN', 'CLOSED']), reopenReason: z.string().trim().min(8).max(500).optional() }).superRefine((input, ctx) => {
      if (input.status === 'OPEN' && !input.reopenReason) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'برای بازگشایی دوره، دلیل معتبر الزامی است.', path: ['reopenReason'] });
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await financeService.setFiscalPeriodStatus(
          requireShopId(ctx.user.shopId), input.periodId, ctx.user.id, input.status, input.reopenReason,
        );
      } catch (error) { mapFinanceError(error); }
    }),

  requestSalesReturn: scopedProcedure('finance:accounts:manage')
    .input(z.object({
      orderId: z.string().trim().min(1).max(128),
      idempotencyKey: z.string().trim().min(8).max(128),
      lines: z.array(z.object({
        orderItemId: z.string().trim().min(1).max(128),
        quantity: z.number().int().positive().safe(),
      })).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await salesReturnRequestService.request(
          requireShopId(ctx.user.shopId), input.orderId, input.idempotencyKey, input.lines, ctx.user.id,
        );
      } catch (error) { mapFinanceError(error); }
    }),


  receiveSalesReturn: scopedProcedure('finance:accounts:manage')
    .input(z.object({
      salesReturnId: z.string().trim().min(1).max(128),
      lines: z.array(z.object({
        orderItemId: z.string().trim().min(1).max(128),
        disposition: z.enum(['RESTOCK', 'DAMAGED', 'DISPOSAL', 'NO_STOCK']),
      })).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await salesReturnRequestService.receive(
          requireShopId(ctx.user.shopId), input.salesReturnId, ctx.user.id, input.lines,
        );
      } catch (error) { mapFinanceError(error); }
    }),

  approveSalesReturn: scopedProcedure('finance:accounts:manage')
    .input(z.object({ salesReturnId: z.string().trim().min(1).max(128) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await salesReturnRequestService.approve(
          requireShopId(ctx.user.shopId), input.salesReturnId, ctx.user.id,
        );
      } catch (error) { mapFinanceError(error); }
    }),

  createSaleDraftFromFinalizedEvent: scopedProcedure('finance:accounts:manage')
    .input(z.object({ eventId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await orderSaleAccountingService.createDraftFromFinalizedEvent(
          requireShopId(ctx.user.shopId), input.eventId, ctx.user.id,
        );
      } catch (error) { mapFinanceError(error); }
    }),

  createPaymentSettlementDraft: scopedProcedure('finance:accounts:manage')
    .input(z.object({ paymentId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await paymentSettlementAccountingService.createDraftFromCapturedPayment(
          requireShopId(ctx.user.shopId), input.paymentId, ctx.user.id,
        );
      } catch (error) { mapFinanceError(error); }
    }),

  createRefundSettlementDraft: scopedProcedure('finance:accounts:manage')
    .input(z.object({ refundId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await refundSettlementAccountingService.createDraftFromCompletedRefund(
          requireShopId(ctx.user.shopId), input.refundId, ctx.user.id,
        );
      } catch (error) { mapFinanceError(error); }
    }),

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

  reverseVoucher: scopedProcedure('finance:accounts:manage')
    .input(z.object({
      voucherId: z.string().min(1),
      date: z.date(),
      reason: z.string().trim().min(8).max(500),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await financeService.reverseVoucher(input, requireShopId(ctx.user.shopId), ctx.user.id);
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

  getPostedVouchers: scopedProcedure('finance:accounts:read')
    .query(async ({ ctx }) => financeService.getPostedVouchers(requireShopId(ctx.user.shopId))),

  getPostingAccounts: scopedProcedure('finance:accounts:read')
    .query(async ({ ctx }) => financeService.getPostingAccounts(requireShopId(ctx.user.shopId))),


  getSalesSummary: scopedProcedure('finance:accounts:read')
    .input(z.object({
      dateFrom: z.date(),
      dateTo: z.date(),
      branchId: z.string().trim().min(1).max(128).optional(),
    }).superRefine((input, ctx) => {
      if (input.dateFrom > input.dateTo) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'تاریخ شروع نباید بعد از تاریخ پایان باشد.', path: ['dateFrom'] });
      }
    }))
    .query(async ({ ctx, input }) => {
      try {
        return await financeService.getSalesSummary(requireShopId(ctx.user.shopId), input.dateFrom, input.dateTo, input.branchId);
      } catch (error) { mapFinanceError(error); }
    }),


  getBranchSalesComparison: scopedProcedure('finance:accounts:read')
    .input(z.object({
      dateFrom: z.date(),
      dateTo: z.date(),
      branchIds: z.array(z.string().trim().min(1).max(128)).min(2).max(20),
    }).superRefine((input, ctx) => {
      if (input.dateFrom > input.dateTo) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'تاریخ شروع نباید بعد از تاریخ پایان باشد.', path: ['dateFrom'] });
      }
      if (new Set(input.branchIds).size !== input.branchIds.length) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'انتخاب شعبه تکراری مجاز نیست.', path: ['branchIds'] });
      }
    }))
    .query(async ({ ctx, input }) => {
      try {
        return await financeService.getBranchSalesComparison(
          requireShopId(ctx.user.shopId), input.dateFrom, input.dateTo, input.branchIds,
        );
      } catch (error) { mapFinanceError(error); }
    }),

  getTrialBalance: scopedProcedure('finance:accounts:read')
    .input(z.object({ branchId: z.string().trim().min(1).max(128).optional() }).optional())
    .query(async ({ ctx, input }) => financeService.getTrialBalance(requireShopId(ctx.user.shopId), input?.branchId)),

  getAccountLedger: scopedProcedure('finance:accounts:read')
    .input(z.object({
      accountId: z.string().min(1),
      branchId: z.string().trim().min(1).max(128).optional(),
      dateFrom: z.date().optional(),
      dateTo: z.date().optional(),
    }).superRefine((input, ctx) => {
      if (input.dateFrom && input.dateTo && input.dateFrom > input.dateTo) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'تاریخ شروع نباید بعد از تاریخ پایان باشد.', path: ['dateFrom'] });
      }
    }))
    .query(async ({ ctx, input }) => {
      try {
        return await financeService.getAccountLedger(
          requireShopId(ctx.user.shopId), input.accountId, input.dateFrom, input.dateTo, input.branchId,
        );
      } catch (error) { mapFinanceError(error); }
    }),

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
