import { AccountType, VoucherStatus, Prisma } from '@prisma/client';
import type { AmountUnit } from './amount-unit';

export interface AccountDTO {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  isActive: boolean;
  parentId: string | null;
}

export interface LedgerEntryDTO {
  id?: string;
  accountId: string;
  debit: Prisma.Decimal;
  credit: Prisma.Decimal;
}

export interface JournalVoucherDTO {
  id: string;
  voucherNo: string;
  date: Date;
  description: string | null;
  status: VoucherStatus;
  amountUnit: AmountUnit | null;
  entries: LedgerEntryDTO[];
}

export interface CreateVoucherInput {
  date: Date;
  amountUnit: AmountUnit;
  description?: string;
  reference?: string;
  entries: Array<{
    accountCode: string;
    debit: number;
    credit: number;
  }>;
}
