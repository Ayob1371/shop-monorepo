export class PaymentDomainError extends Error {
  constructor(
    message: string,
    public readonly code: 'PAYMENT_NOT_FOUND' | 'FINANCIAL_ACCOUNT_NOT_FOUND' | 'ORDER_NOT_FOUND' |
      'IDEMPOTENCY_CONFLICT' | 'INVALID_PAYMENT_STATE' | 'INVALID_PAYMENT_AMOUNT' |
      'ALLOCATION_EXCEEDS_ORDER' | 'REFUND_EXCEEDS_CAPTURED' | 'ORDER_CURRENCY_UNCONFIGURED' | 'ORDER_AMOUNT_UNIT_UNCONFIGURED' | 'REFUND_ALLOCATION_REQUIRED' | 'INVALID_REFUND_ALLOCATION'
  ) {
    super(message);
    this.name = 'PaymentDomainError';
  }
}
