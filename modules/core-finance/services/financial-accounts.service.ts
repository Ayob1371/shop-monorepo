import { FinancialAccountKind, PaymentRecordStatus, Prisma, type PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';

export interface CreateFinancialAccountInput {
  code: string;
  name: string;
  kind: FinancialAccountKind;
  currencyCode: string;
  chartOfAccountId?: string;
  isDefault?: boolean;
}

export class FinancialAccountsService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(shopId: string, includeInactive = false) {
    return this.prisma.financialAccount.findMany({
      where: { shopId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ kind: 'asc' }, { currencyCode: 'asc' }, { code: 'asc' }],
    });
  }

  async create(shopId: string, input: CreateFinancialAccountInput) {
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    const currencyCode = input.currencyCode.toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9._-]{1,31}$/.test(code)) {
      throw new DomainError('Account code must be 2-32 uppercase letters, numbers, dots, underscores or hyphens.', 'INVALID_FINANCIAL_ACCOUNT');
    }
    if (!name) throw new DomainError('Account name is required.', 'INVALID_FINANCIAL_ACCOUNT');
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      throw new DomainError('Currency code must contain exactly three letters.', 'INVALID_FINANCIAL_ACCOUNT');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        if (input.chartOfAccountId) {
          const chartAccount = await tx.chartOfAccount.findFirst({
            where: { id: input.chartOfAccountId, shopId, isActive: true, allowPosting: true, archivedAt: null, type: 'ASSET' },
            select: { id: true },
          });
          if (!chartAccount) {
            throw new DomainError('Linked ledger account must be an active posting ASSET account in this shop.', 'CHART_ACCOUNT_NOT_FOUND');
          }
        }
        if (input.isDefault) {
          await tx.financialAccount.updateMany({
            where: { shopId, kind: input.kind, currencyCode, isActive: true, isDefault: true },
            data: { isDefault: false },
          });
        }
        return tx.financialAccount.create({
          data: { shopId, code, name, kind: input.kind, currencyCode, chartOfAccountId: input.chartOfAccountId, isDefault: input.isDefault ?? false },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainError('An account with this code already exists in this shop, or the default account changed concurrently.', 'FINANCIAL_ACCOUNT_CONFLICT');
      }
      throw error;
    }
  }

  async deactivate(shopId: string, accountId: string) {
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.financialAccount.findFirst({
        where: { id: accountId, shopId, isActive: true },
        select: { id: true },
      });
      if (!account) throw new DomainError('Financial account was not found or is already inactive.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
      const pendingPayments = await tx.payment.count({
        where: { shopId, financialAccountId: accountId, status: PaymentRecordStatus.PENDING },
      });
      if (pendingPayments > 0) {
        throw new DomainError('This account has pending payments. Resolve them before deactivation.', 'FINANCIAL_ACCOUNT_HAS_PENDING_PAYMENTS');
      }
      return tx.financialAccount.update({
        where: { id: account.id },
        data: { isActive: false, isDefault: false },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
