import { PrismaClient, Prisma } from '@prisma/client';
import { CreateVoucherInput, JournalVoucherDTO } from '../domain/types';
import { AccountNotFoundError, UnbalancedVoucherError, ZeroAmountEntryError } from '../domain/errors';
import { FinanceMapper } from '../infrastructure/mappers';

export class FinanceService {
  constructor(private readonly prisma: PrismaClient) {}

  async createVoucher(input: CreateVoucherInput): Promise<JournalVoucherDTO> {
    const { entries, date, description, reference } = input;

    let totalDebit = new Prisma.Decimal(0);
    let totalCredit = new Prisma.Decimal(0);

    for (const entry of entries) {
      if (entry.debit === 0 && entry.credit === 0) {
        throw new ZeroAmountEntryError();
      }
      totalDebit = totalDebit.plus(entry.debit);
      totalCredit = totalCredit.plus(entry.credit);
    }

    if (!totalDebit.equals(totalCredit)) {
      throw new UnbalancedVoucherError(totalDebit.toNumber(), totalCredit.toNumber());
    }

    const voucher = await this.prisma.$transaction(async (tx) => {
      const voucherNo = `JV-${Date.now()}`;
      
      const accountCodes = entries.map(e => e.accountCode);
      const accounts = await tx.chartOfAccount.findMany({
        where: { code: { in: accountCodes } }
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
    });

    return FinanceMapper.toVoucherDTO(voucher);
  }

  async getTrialBalance(): Promise<Array<{ accountCode: string; accountName: string; balance: number }>> {
    const accounts = await this.prisma.chartOfAccount.findMany({
      include: {
        ledgerEntries: true,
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
