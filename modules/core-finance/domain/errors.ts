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

export class InvalidEntrySideError extends DomainError {
  constructor() {
    super('Ledger entry cannot have both debit and credit amounts.', 'INVALID_ENTRY_SIDE');
  }
}

export class DuplicateVoucherError extends DomainError {
  constructor(reference: string) {
    super(`Voucher number conflict (reference: ${reference}). Please retry.`, 'DUPLICATE_VOUCHER');
  }
}

export class InvalidVoucherStateError extends DomainError {
  constructor() { super('Voucher is not in a postable state.', 'INVALID_VOUCHER_STATE'); }
}

export class VoucherIdempotencyConflictError extends DomainError {
  constructor() {
    super('The idempotency key is already associated with a different voucher payload.', 'VOUCHER_IDEMPOTENCY_CONFLICT');
  }
}
