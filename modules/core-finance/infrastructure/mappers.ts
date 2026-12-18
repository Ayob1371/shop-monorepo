import { ChartOfAccount, JournalVoucher, LedgerEntry } from '@prisma/client';
import { AccountDTO, JournalVoucherDTO, LedgerEntryDTO } from '../domain/types';

export class FinanceMapper {
  static toAccountDTO(account: ChartOfAccount): AccountDTO {
    return {
      id: account.id,
      code: account.code,
      name: account.name,
      type: account.type,
      isActive: account.isActive,
      parentId: account.parentId,
    };
  }

  static toLedgerEntryDTO(entry: LedgerEntry): LedgerEntryDTO {
    return {
      id: entry.id,
      accountId: entry.accountId,
      debit: entry.debit,
      credit: entry.credit,
    };
  }

  static toVoucherDTO(voucher: JournalVoucher & { entries: LedgerEntry[] }): JournalVoucherDTO {
    return {
      id: voucher.id,
      voucherNo: voucher.voucherNo,
      date: voucher.date,
      description: voucher.description,
      status: voucher.status,
      amountUnit: voucher.amountUnit,
      branchId: voucher.branchId ?? null,
      entries: voucher.entries.map(this.toLedgerEntryDTO),
    };
  }
}
