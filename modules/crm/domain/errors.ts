export class DomainError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class CustomerNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Customer with id ${id} not found.`, 'CUSTOMER_NOT_FOUND');
  }
}

export class DuplicateReviewError extends DomainError {
  constructor() {
    super('You have already reviewed this product.', 'DUPLICATE_REVIEW');
  }
}

export class InsufficientPointsError extends DomainError {
  constructor() {
    super('Customer does not have enough loyalty points.', 'INSUFFICIENT_POINTS');
  }
}

export class InsufficientWalletBalanceError extends DomainError {
  constructor() {
    super('Customer does not have enough wallet balance.', 'INSUFFICIENT_WALLET_BALANCE');
  }
}

export class InvalidRatingError extends DomainError {
  constructor() {
    super('Rating must be between 1 and 5.', 'INVALID_RATING');
  }
}
