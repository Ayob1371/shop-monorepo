import { PrismaClient, Prisma } from '@prisma/client';
import { CreateVoucherInput, JournalVoucherDTO } from '../domain/types';
import { AccountNotFoundError, UnbalancedVoucherError, ZeroAmountEntryError, InvalidEntrySideError, DuplicateVoucherError } from '../domain/errors';
import { FinanceMapper } from '../infrastructure/mappers';

export class FinanceService {
  constructor(private readonly prisma: PrismaClient) {}

  async createVoucher(input: CreateVoucherInput, shopId: string): Promise<JournalVoucherDTO> {
    const { entries, date, description, reference } = input;

    let totalDebit = new Prisma.Decimal(0);
    let totalCredit = new Prisma.Decimal(0);

    for (const entry of entries) {
      if (entry.debit === 0 && entry.credit === 0) {
        throw new ZeroAmountEntryError();
      }
      // قاعده‌ی حسابداری دوطرفه: هر ردیف فقط یک سمت (بدهکار XOR بستانکار)
      if (entry.debit > 0 && entry.credit > 0) {
        throw new InvalidEntrySideError();
      }
      totalDebit = totalDebit.plus(entry.debit);
      totalCredit = totalCredit.plus(entry.credit);
    }

    if (!totalDebit.equals(totalCredit)) {
      throw new UnbalancedVoucherError(totalDebit.toNumber(), totalCredit.toNumber());
    }

    const voucher = await this.prisma.$transaction(async (tx) => {
      // Fix: پسوند تصادفی برای کاهش تصادم در ثبت همزمان
      // (تصادم باقی‌مانده توسط قید unique دیتابیس گرفته و به‌صورت typed گزارش می‌شود)
      const voucherNo = `JV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      
      const accountCodes = entries.map(e => e.accountCode);
      // اسکوپ مستأجری: کدینگ حساب‌ها per-shop است (@@unique([shopId, code]))
      const accounts = await tx.chartOfAccount.findMany({
        where: { code: { in: accountCodes }, shopId }
      });

      if (accounts.length !== accountCodes.length) {
        const foundCodes = new Set(accounts.map(a => a.code));
        const missingCode = accountCodes.find(code => !foundCodes.has(code));
        throw new AccountNotFoundError(missingCode || 'UNKNOWN');
      }

      const accountMap = new Map(accounts.map(a => [a.code, a.id] as const));

      const createdVoucher = await tx.journalVoucher.create({
        data: {
          voucherNo,
          shopId,
          date,
          description,
          reference,
          status: 'POSTED',
          entries: {
            create: entries.map(entry => ({
              accountId: accountMap.get(entry.accountCode)!,
              debit: new Prisma.Decimal(entry.debit),
              credit: new Prisma.Decimal(entry.credit),
            }))
          }
        },
        include: { entries: true }
      });

      return createdVoucher;
    }).catch((error) => {
      // تصادم voucherNo (قید unique دیتابیس) → خطای typed به‌جای 500
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DuplicateVoucherError(input.reference || 'unknown');
      }
      throw error;
    });

    return FinanceMapper.toVoucherDTO(voucher);
  }

  async getTrialBalance(shopId: string): Promise<Array<{ accountCode: string; accountName: string; balance: number }>> {
    // NOTE: مدل‌های مالی هنوز shopId ندارند (فاز اسکیما) — تراز آزمایشی فعلاً
    // ترکیبی از همه‌ی مستأجرهاست و در فاز اسکیما باید scope-دار شود.
    // Fix: فقط اسناد POSTED — اسناد DRAFT/REVERSED نباید در تراز دیده شوند
    // اسکوپ مستأجری: فقط حساب‌های همین فروشگاه
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { shopId },
      include: {
        ledgerEntries: {
          where: { voucher: { status: 'POSTED' } },
        },
      }
    });

    return accounts.map(acc => {
      const debitSum = acc.ledgerEntries.reduce((sum, e) => sum.plus(e.debit), new Prisma.Decimal(0));
      const creditSum = acc.ledgerEntries.reduce((sum, e) => sum.plus(e.credit), new Prisma.Decimal(0));
      const balance = debitSum.minus(creditSum).toNumber();
      
      return {
        accountCode: acc.code,
        accountName: acc.name,
        balance
      };
    });
  }
}
