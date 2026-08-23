export class DomainError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class AccountNotFoundError extends DomainError {
  constructor(code: string) {
    super(`Account with code ${code} not found.`, 'ACCOUNT_NOT_FOUND');
  }
}

export class UnbalancedVoucherError extends DomainError {
  constructor(debitSum: number, creditSum: number) {
    super(`Voucher is not balanced. Total Debit: ${debitSum}, Total Credit: ${creditSum}.`, 'UNBALANCED_VOUCHER');
  }
}

export class ZeroAmountEntryError extends DomainError {
  constructor() {
    super('Ledger entry cannot have zero amount for both debit and credit.', 'ZERO_AMOUNT_ENTRY');
  }
}
