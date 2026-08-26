// Workspace Internal Imports
import { prisma, Prisma } from '@shop/database';
import { SettlementResult, ProcessPaymentInput } from '../domain/types';
import { ShopNotFoundError } from '../domain/errors';

// Main Logic Implementation
export class CommissionService {
  async processOrderPayment(input: ProcessPaymentInput): Promise<SettlementResult> {
    const { orderId, shopId, totalAmount } = input;
    const totalAmountDecimal = new Prisma.Decimal(totalAmount);

    return await prisma.$transaction(async (tx) => {
      // ۱. استخراج اطلاعات فروشگاه و درصد کارمزد
      const shop = await tx.shop.findUnique({
        where: { id: shopId },
        include: { owner: true },
      });

      if (!shop) {
        throw new ShopNotFoundError(shopId);
      }

      // ۲. محاسبات مالی
      const commissionRate = shop.commissionRate;
      const commissionAmount = totalAmountDecimal.times(commissionRate);
      const sellerShare = totalAmountDecimal.minus(commissionAmount);

      // ۳. شارژ کیف پول مالک فروشگاه
      await tx.user.update({
        where: { id: shop.ownerId },
        data: {
          walletBalance: { increment: sellerShare },
        },
      });

      // ۴. ثبت سند حسابداری دوبل (Double-Entry)
      const voucherNo = `COM-${Date.now()}`;
      await tx.journalVoucher.create({
        data: {
          voucherNo,
          date: new Date(),
          description: `Settlement for Order ${orderId}`,
          status: 'POSTED',
          reference: orderId,
          entries: {
            create: [
              { accountId: 'RECEIVABLE_ACCOUNT_ID', debit: totalAmountDecimal, credit: new Prisma.Decimal(0) },
              { accountId: 'COMMISSION_REVENUE_ID', debit: new Prisma.Decimal(0), credit: commissionAmount },
              { accountId: 'SHOP_PAYABLE_ID', debit: new Prisma.Decimal(0), credit: sellerShare },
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
      };
    });
  }
}
