export class DomainError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class UnauthorizedError extends DomainError {
  constructor() {
    super('You do not have permission to access this resource.', 'UNAUTHORIZED');
  }
}

export class InvalidDateRangeError extends DomainError {
  constructor() {
    super('Start date cannot be after end date.', 'INVALID_DATE_RANGE');
  }
}
