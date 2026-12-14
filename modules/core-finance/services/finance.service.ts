import { PrismaClient, Prisma } from '@prisma/client';
import { toCanonicalRial } from '../domain/amount-unit';
import { CreateVoucherInput, JournalVoucherDTO } from '../domain/types';
import { AccountNotFoundError, UnbalancedVoucherError, ZeroAmountEntryError, InvalidEntrySideError, DuplicateVoucherError } from '../domain/errors';
import { FinanceMapper } from '../infrastructure/mappers';

export class FinanceService {
  constructor(private readonly prisma: PrismaClient) {}

  async createVoucher(input: CreateVoucherInput, shopId: string): Promise<JournalVoucherDTO> {
    const { entries, date, description, reference } = input;

    if (entries.length < 2) {
      throw new RangeError('A journal voucher must contain at least two entries');
    }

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
      if (!Number.isSafeInteger(entry.debit) || !Number.isSafeInteger(entry.credit)) {
        throw new RangeError('Journal amounts must be non-negative safe integers');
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
      
      const accountCodes = [...new Set(entries.map(e => e.accountCode))];
      // اسکوپ مستأجری: کدینگ حساب‌ها per-shop است (@@unique([shopId, code]))
      const accounts = await tx.chartOfAccount.findMany({
        where: { code: { in: accountCodes }, shopId, isActive: true, allowPosting: true, archivedAt: null }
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
          amountUnit: input.amountUnit,
          entries: {
            create: entries.map(entry => ({
              accountId: accountMap.get(entry.accountCode)!,
              // Every new ledger entry is persisted in canonical rial.
              debit: new Prisma.Decimal(toCanonicalRial(entry.debit, input.amountUnit)),
              credit: new Prisma.Decimal(toCanonicalRial(entry.credit, input.amountUnit)),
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

  async getPostingAccounts(shopId: string): Promise<Array<{ accountCode: string; accountName: string; type: string }>> {
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { shopId, isActive: true, allowPosting: true, archivedAt: null },
      orderBy: { code: 'asc' },
      select: { code: true, name: true, type: true },
    });
    return accounts.map(account => ({ accountCode: account.code, accountName: account.name, type: account.type }));
  }

  async getTrialBalance(shopId: string): Promise<Array<{ accountCode: string; accountName: string; balance: number }>> {
    // Only denomination-verified vouchers are included; legacy NULL rows stay quarantined.
    // Fix: فقط اسناد POSTED — اسناد DRAFT/REVERSED نباید در تراز دیده شوند
    // اسکوپ مستأجری: فقط حساب‌های همین فروشگاه
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { shopId },
      include: {
        ledgerEntries: {
          // Legacy vouchers without a verified unit are intentionally excluded.
          where: { voucher: { shopId, status: 'POSTED', amountUnit: { not: null } } },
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
