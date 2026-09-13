// Interfaces & Types
export class DomainError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class ShopNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Shop with id ${id} not found.`, 'SHOP_NOT_FOUND');
  }
}

export class OrderNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Order with id ${id} not found.`, 'ORDER_NOT_FOUND');
  }
}

export class OrderNotCompletedError extends DomainError {
  constructor(id: string, status: string) {
    super(`Order ${id} is not eligible for settlement (status: ${status}).`, 'ORDER_NOT_COMPLETED');
  }
}

export class DuplicateSettlementError extends DomainError {
  constructor(orderId: string) {
    super(`Order ${orderId} has already been settled.`, 'DUPLICATE_SETTLEMENT');
  }
}

export class InvalidSettlementAmountError extends DomainError {
  constructor(amount: number) {
    super(`Order total amount must be positive, got ${amount}.`, 'INVALID_SETTLEMENT_AMOUNT');
  }
}

export class AccountConfigError extends DomainError {
  constructor(code: string) {
    super(`Account with code ${code} is missing in ChartOfAccount. Settlement cannot proceed.`, 'ACCOUNT_CONFIG_MISSING');
  }
}
