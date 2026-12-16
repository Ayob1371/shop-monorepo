import type { AccountType, PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';

export const ACCOUNTING_ACCOUNT_ROLES = {
  CASH_ON_HAND: 'ASSET',
  BANK: 'ASSET',
  PAYMENT_GATEWAY_CLEARING: 'ASSET',
  ACCOUNTS_RECEIVABLE: 'ASSET',
  INVENTORY: 'ASSET',
  SALES_REVENUE: 'REVENUE',
  SALES_RETURNS: 'REVENUE',
  SALES_DISCOUNTS: 'REVENUE',
  TAX_PAYABLE: 'LIABILITY',
  COST_OF_GOODS_SOLD: 'EXPENSE',
  DELIVERY_EXPENSE: 'EXPENSE',
  PAYMENT_PROCESSING_FEES: 'EXPENSE',
} as const satisfies Record<string, AccountType>;

export type AccountingAccountRole = keyof typeof ACCOUNTING_ACCOUNT_ROLES;

export class ShopAccountingAccountMappingService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(shopId: string) {
    return this.prisma.shopAccountingAccountMapping.findMany({
      where: { shopId },
      include: { chartOfAccount: { select: { id: true, code: true, name: true, type: true } } },
      orderBy: { role: 'asc' },
    });
  }

  async set(shopId: string, role: AccountingAccountRole, chartOfAccountId: string) {
    if (!Object.prototype.hasOwnProperty.call(ACCOUNTING_ACCOUNT_ROLES, role)) {
      throw new DomainError('Unknown accounting mapping role.', 'INVALID_ACCOUNTING_MAPPING_ROLE');
    }
    const expectedType = ACCOUNTING_ACCOUNT_ROLES[role];
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.chartOfAccount.findFirst({
        where: {
          id: chartOfAccountId,
          shopId,
          isActive: true,
          allowPosting: true,
          archivedAt: null,
          type: expectedType,
        },
        select: { id: true },
      });
      if (!account) {
        throw new DomainError(
          `The selected ledger account must be an active, postable ${expectedType} account belonging to this shop.`,
          'INVALID_ACCOUNTING_MAPPING_TARGET',
        );
      }
      return tx.shopAccountingAccountMapping.upsert({
        where: { shopId_role: { shopId, role } },
        create: { shopId, role, chartOfAccountId: account.id },
        update: { chartOfAccountId: account.id },
        include: { chartOfAccount: { select: { id: true, code: true, name: true, type: true } } },
      });
    });
  }

  async clear(shopId: string, role: AccountingAccountRole): Promise<boolean> {
    if (!Object.prototype.hasOwnProperty.call(ACCOUNTING_ACCOUNT_ROLES, role)) {
      throw new DomainError('Unknown accounting mapping role.', 'INVALID_ACCOUNTING_MAPPING_ROLE');
    }
    const result = await this.prisma.shopAccountingAccountMapping.deleteMany({ where: { shopId, role } });
    return result.count > 0;
  }
}
