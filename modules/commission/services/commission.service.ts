// Workspace Internal Imports
import { prisma, Prisma } from '@shop/database';
import { SettlementResult, ProcessPaymentInput } from '../domain/types';
import {
  ShopNotFoundError,
  OrderNotFoundError,
  OrderNotCompletedError,
  DuplicateSettlementError,
  InvalidSettlementAmountError,
  AccountConfigError,
} from '../domain/errors';

// کدهای حساب موردنیاز تسویه — باید در ChartOfAccount با همین code تعریف شده باشند.
// (فاز اسکیما/seed: این سه حساب seed می‌شوند؛ تا آن زمان تسویه با ACCOUNT_CONFIG_MISSING شکست می‌خورد
//  که رفتار ایمن است — پول جابه‌جا نمی‌شود.)
const REQUIRED_ACCOUNT_CODES = ['RECEIVABLE', 'COMMISSION_REVENUE', 'SHOP_PAYABLE'] as const;

// Main Logic Implementation
export class CommissionService {
  async processOrderPayment(input: ProcessPaymentInput): Promise<SettlementResult> {
    const { orderId, shopId } = input;

    return await prisma.$transaction(async (tx) => {
      // ۱. مبلغ واقعی فقط از خود سفارش خوانده می‌شود (C4 — ضد کلاهبرداری ورودی)
      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { id: true, shopId: true, total: true, status: true },
      });
      if (!order) throw new OrderNotFoundError(orderId);

      // ۲. گارد مستأجری: سفارش باید متعلق به همان فروشگاهی باشد که ادعا می‌شود
      if (order.shopId !== shopId) throw new OrderNotFoundError(orderId);

      // ۳. فقط سفارش تکمیل‌شده قابل تسویه است
      if (order.status !== 'COMPLETED') {
        throw new OrderNotCompletedError(orderId, order.status);
      }

      // ۴. idempotency: اگر برای همین سفارش قبلاً سند تسویه POSTED ثبت شده، ممنوع
      //    (reference ی سند = orderId — قید unique سطح دیتابیس هم پشتیبان است)
      const existing = await tx.journalVoucher.findFirst({
        where: { reference: orderId, status: 'POSTED' },
        select: { id: true },
      });
      if (existing) throw new DuplicateSettlementError(orderId);

      // ۵. استخراج فروشگاه و نرخ کارمزد
      const shop = await tx.shop.findUnique({
        where: { id: shopId },
        include: { owner: true },
      });
      if (!shop) throw new ShopNotFoundError(shopId);

      // ۶. محاسبات مالی (Decimal)
      const totalAmountDecimal = order.total;
      if (totalAmountDecimal.lte(0)) {
        throw new InvalidSettlementAmountError(totalAmountDecimal.toNumber());
      }
      const commissionAmount = totalAmountDecimal.times(shop.commissionRate);
      const sellerShare = totalAmountDecimal.minus(commissionAmount);

      // ۷. حساب‌های موردنیاز با code (C1 — حذف UUID های جعلی)
      // اسکوپ مستأجری: کدینگ per-shop
      const accounts = await tx.chartOfAccount.findMany({
        where: { code: { in: [...REQUIRED_ACCOUNT_CODES] }, shopId },
        select: { id: true, code: true },
      });
      const accountMap = new Map(accounts.map((a) => [a.code, a.id] as const));
      for (const code of REQUIRED_ACCOUNT_CODES) {
        if (!accountMap.has(code)) throw new AccountConfigError(code);
      }

      // ۸. شارژ کیف پول مالک فروشگاه (فروش خالص بعد از کارمزد)
      await tx.user.update({
        where: { id: shop.ownerId },
        data: {
          walletBalance: { increment: sellerShare },
        },
      });

      // ۹. سند حسابداری دوبل — تراز تضمین‌شده:
      //    بدهکار RECEIVABLE به مبلغ کل = بستانکار COMMISSION_REVENUE + SHOP_PAYABLE
      const voucherNo = `COM-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      await tx.journalVoucher.create({
        data: {
          voucherNo,
          shopId,
          date: new Date(),
          description: `Settlement for Order ${orderId}`,
          status: 'POSTED',
          reference: orderId,
          entries: {
            create: [
              { accountId: accountMap.get('RECEIVABLE')!, debit: totalAmountDecimal, credit: new Prisma.Decimal(0) },
              { accountId: accountMap.get('COMMISSION_REVENUE')!, debit: new Prisma.Decimal(0), credit: commissionAmount },
              { accountId: accountMap.get('SHOP_PAYABLE')!, debit: new Prisma.Decimal(0), credit: sellerShare },
            ],
          },
        },
      });

      return {
        orderId,
        shopId,
        totalAmount: totalAmountDecimal.toNumber(),
        commissionAmount: commissionAmount.toNumber(),
        sellerShare: sellerShare.toNumber(),
        voucherNo,
      };
    });
  }
}
