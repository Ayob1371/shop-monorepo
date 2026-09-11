export class DomainError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class OrderNotFoundError extends DomainError {
  constructor(orderId: string) {
    super(`Order with ID ${orderId} not found.`, 404, 'ORDER_NOT_FOUND');
  }
}

export class ShiftClosedError extends DomainError {
  constructor(shiftId: string) {
    super(`Shift ${shiftId} is already closed.`, 400, 'SHIFT_CLOSED');
  }
}

export class ReservationConflictError extends DomainError {
  constructor(tableId: string, startTime: Date) {
    super(`Table ${tableId} is already reserved around ${startTime.toISOString()}.`, 409, 'RESERVATION_CONFLICT');
  }
}

export class FraudAlertError extends DomainError {
  constructor(reason: string) {
    super(`Fraud alert triggered: ${reason}`, 403, 'FRAUD_ALERT');
  }
}

export class InvalidStateTransitionError extends DomainError {
  constructor(from: string, to: string) {
    super(`Cannot transition order from ${from} to ${to}.`, 400, 'INVALID_STATE_TRANSITION');
  }
}

export class ForbiddenError extends DomainError {
  constructor(message: string) {
    super(message, 403, 'FORBIDDEN');
  }
}

export class InvalidDiscountError extends DomainError {
  constructor(reason: string) {
    super(reason, 400, 'INVALID_DISCOUNT');
  }
}

export class ShiftAlreadyOpenError extends DomainError {
  constructor(cashierId: string) {
    super(`Cashier ${cashierId} already has an open shift.`, 409, 'SHIFT_ALREADY_OPEN');
  }
}

export class TransactionFailedError extends DomainError {
  constructor(message: string) {
    super(message, 409, 'TRANSACTION_CONFLICT');
  }
}
