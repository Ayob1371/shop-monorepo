import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import { PaymentDomainError } from '../domain/errors';
import { PaymentsService } from '../services/payments.service';

describe('PaymentsService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('scopes payment lookup to the authenticated shop before a manual capture', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const tx = { payment: { findFirst } };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.captureManual('SHOP_A', 'PAYMENT_FROM_SHOP_B', 'USER_A'))
      .rejects.toBeInstanceOf(PaymentDomainError);

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'PAYMENT_FROM_SHOP_B', shopId: 'SHOP_A' },
      include: { allocations: true },
    });
  });

  it('rejects wallet and on-account methods until their settlement flows exist', async () => {
    const transaction = vi.fn();
    const prisma = { $transaction: transaction } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.createIntent('SHOP_A', 'USER_A', {
      method: 'ON_ACCOUNT' as never,
      amount: '10.00',
      currencyCode: 'IRR',
      financialAccountId: 'ACCOUNT_A',
      idempotencyKey: 'unsupported-method-1',
    })).rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });

    expect(transaction).not.toHaveBeenCalled();
  });

  it('does not allow a gateway payment to be manually marked as captured', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'PAYMENT_1',
      shopId: 'SHOP_A',
      method: 'GATEWAY',
      status: 'PENDING',
      financialAccountId: 'CLEARING_1',
      allocations: [],
    });
    const update = vi.fn();
    const tx = { payment: { findFirst, update } };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.captureManual('SHOP_A', 'PAYMENT_1', 'USER_A'))
      .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });

    expect(update).not.toHaveBeenCalled();
  });

  it('returns an existing payment only when the idempotency request hash matches', async () => {
    const existing = { id: 'PAYMENT_1', requestHash: 'different-request-hash' };
    const findFirst = vi.fn().mockResolvedValue(existing);
    const tx = { payment: { findFirst } };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.createIntent('SHOP_A', 'USER_A', {
      method: 'CASH',
      amount: '10.00',
      currencyCode: 'IRR',
      financialAccountId: 'CASH_1',
      idempotencyKey: 'same-key-123',
    })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });

    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { shopId: 'SHOP_A', idempotencyKey: 'same-key-123' },
    }));
  });
  it('blocks allocations when an IRR order has no proven Rial/Toman unit', async () => {
    const tx = {
      payment: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
      financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1' }) },
      order: { findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_1', total: '120000', status: 'PENDING', currencyCode: 'IRR', amountUnit: null,
      }) },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.createIntent('SHOP_A', 'USER_A', {
      method: 'CASH', amount: '120000', currencyCode: 'IRR', amountUnit: 'RIAL',
      financialAccountId: 'CASH_1', orderId: 'ORDER_1',
      idempotencyKey: 'unknown-unit-order-1',
    })).rejects.toMatchObject({ code: 'ORDER_AMOUNT_UNIT_UNCONFIGURED' });
    expect(tx.payment.create).not.toHaveBeenCalled();
  });

  it('blocks allocations to legacy orders whose currency is unknown', async () => {
    const tx = {
      payment: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
      financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1' }) },
      order: { findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_1', total: '120000', status: 'PENDING', currencyCode: null,
      }) },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.createIntent('SHOP_A', 'USER_A', {
      method: 'CASH', amount: '120000', currencyCode: 'IRR',
      financialAccountId: 'CASH_1', orderId: 'ORDER_1',
      idempotencyKey: 'legacy-order-1',
    })).rejects.toMatchObject({ code: 'ORDER_CURRENCY_UNCONFIGURED' });
    expect(tx.payment.create).not.toHaveBeenCalled();
  });

  it('rejects allocations when payment and order currencies differ', async () => {
    const tx = {
      payment: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
      financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_USD' }) },
      order: { findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_USD', total: '100', status: 'PENDING', currencyCode: 'USD',
      }) },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.createIntent('SHOP_A', 'USER_A', {
      method: 'CASH', amount: '100', currencyCode: 'IRR',
      financialAccountId: 'CASH_USD', orderId: 'ORDER_USD',
      idempotencyKey: 'currency-mismatch-1',
    })).rejects.toMatchObject({ code: 'ORDER_CURRENCY_UNCONFIGURED' });
    expect(tx.payment.create).not.toHaveBeenCalled();
  });

  it('updates order payment status for a captured non-IRR payment with no Rial/Toman unit', async () => {
    const orderUpdate = vi.fn().mockResolvedValue({});
    const aggregate = vi.fn().mockResolvedValue({
      _sum: { allocatedAmount: new Prisma.Decimal('100.00') },
    });
    const payment = {
      id: 'PAYMENT_USD',
      shopId: 'SHOP_A',
      method: 'CASH',
      status: 'PENDING',
      amount: new Prisma.Decimal('100.00'),
      amountUnit: null,
      currencyCode: 'USD',
      financialAccountId: 'CASH_USD',
      allocations: [{
        id: 'ALLOCATION_USD',
        orderId: 'ORDER_USD',
        amountUnit: null,
      }],
    };
    const tx = {
      payment: {
        findFirst: vi.fn().mockResolvedValue(payment),
        update: vi.fn().mockResolvedValue({ ...payment, status: 'CAPTURED' }),
      },
      financialAccount: {
        findFirst: vi.fn().mockResolvedValue({ id: 'CASH_USD', currencyCode: 'USD' }),
      },
      treasuryMovement: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'MOVEMENT_1',
          status: 'POSTED',
          movementType: 'RECEIVE',
          fromFinancialAccountId: null,
          toFinancialAccountId: 'CASH_USD',
          amount: new Prisma.Decimal('100.00'),
          amountUnit: null,
          currencyCode: 'USD',
          referenceType: 'PAYMENT',
          referenceId: 'PAYMENT_USD',
        }),
        create: vi.fn(),
      },
      order: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'ORDER_USD',
          total: new Prisma.Decimal('100.00'),
          currencyCode: 'USD',
          amountUnit: null,
        }),
        update: orderUpdate,
      },
      paymentAllocation: { findFirst: vi.fn().mockResolvedValue(null), aggregate },
      refundAllocation: {
        findFirst: vi.fn().mockResolvedValue(null),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('0') } }),
      },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await service.captureManual('SHOP_A', 'PAYMENT_USD', 'USER_A');

    expect(aggregate).toHaveBeenCalledWith({
      where: {
        shopId: 'SHOP_A',
        orderId: 'ORDER_USD',
        amountUnit: null,
        payment: {
          is: {
            currencyCode: 'USD',
            amountUnit: null,
            status: {
              in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'],
            },
          },
        },
      },
      _sum: { allocatedAmount: true },
    });
    expect(orderUpdate).toHaveBeenCalledWith({
      where: { id: 'ORDER_USD' },
      data: { paymentStatus: 'PAID' },
    });
  });

});

  it('reserves requested, pending, and completed refunds against the captured payment amount', async () => {
    const refundCreate = vi.fn();
    const tx = {
      refund: {
        findFirst: vi.fn().mockResolvedValue(null),
        aggregate: vi.fn().mockResolvedValue({
          _sum: { amount: new Prisma.Decimal('80.00') },
        }),
        create: refundCreate,
      },
      payment: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'PAYMENT_1',
          amount: new Prisma.Decimal('100.00'),
          amountUnit: 'TOMAN',
          currencyCode: 'IRR',
          status: 'CAPTURED',
        }),
      },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.requestRefund(
      'SHOP_A', 'USER_A', 'PAYMENT_1', '20.01', 'Customer return', 'refund-limit-001',
    )).rejects.toMatchObject({ code: 'REFUND_EXCEEDS_CAPTURED' });

    expect(tx.refund.aggregate).toHaveBeenCalledWith({
      where: {
        shopId: 'SHOP_A',
        paymentId: 'PAYMENT_1',
        status: { in: ['REQUESTED', 'PENDING', 'COMPLETED'] },
        currencyCode: 'IRR',
        amountUnit: 'TOMAN',
      },
      _sum: { amount: true },
    });
    expect(refundCreate).not.toHaveBeenCalled();
  });

  it('inherits currency and amount unit from the captured payment when requesting a refund', async () => {
    const createdRefund = {
      id: 'REFUND_1',
      amount: new Prisma.Decimal('25.00'),
      amountUnit: 'TOMAN',
      currencyCode: 'IRR',
      status: 'REQUESTED',
    };
    const refundCreate = vi.fn().mockResolvedValue(createdRefund);
    const tx = {
      refund: {
        findFirst: vi.fn().mockResolvedValue(null),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('10.00') } }),
        create: refundCreate,
      },
      payment: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'PAYMENT_1',
          amount: new Prisma.Decimal('100.00'),
          amountUnit: 'TOMAN',
          currencyCode: 'IRR',
          status: 'CAPTURED',
        }),
      },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await expect(service.requestRefund(
      'SHOP_A', 'USER_A', 'PAYMENT_1', '25.00', 'Customer return', 'refund-unit-001',
    )).resolves.toEqual(createdRefund);

    expect(refundCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        shopId: 'SHOP_A',
        paymentId: 'PAYMENT_1',
        amount: new Prisma.Decimal('25.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        requestedBy: 'USER_A',
        status: 'REQUESTED',
      }),
    });
  });



it('rejects a refund when an IRR source payment has no verified Rial/Toman unit', async () => {
  const refundCreate = vi.fn();
  const tx = {
    refund: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn(),
      create: refundCreate,
    },
    payment: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'PAYMENT_LEGACY_IRR',
        amount: new Prisma.Decimal('100000'),
        amountUnit: null,
        currencyCode: 'IRR',
        status: 'CAPTURED',
        allocations: [],
      }),
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.requestRefund(
    'SHOP_A', 'USER_A', 'PAYMENT_LEGACY_IRR', '1000', 'Legacy refund', 'legacy-irr-refund-1',
  )).rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });

  expect(tx.refund.aggregate).not.toHaveBeenCalled();
  expect(refundCreate).not.toHaveBeenCalled();
});

it('does not complete a legacy IRR refund with an unknown amount unit', async () => {
  const legacyRefund = {
    id: 'REFUND_LEGACY_IRR',
    shopId: 'SHOP_A',
    amount: new Prisma.Decimal('1000'),
    amountUnit: null,
    currencyCode: 'IRR',
    status: 'REQUESTED',
    payment: {
      financialAccountId: 'CASH_1',
      currencyCode: 'IRR',
      amountUnit: null,
      status: 'CAPTURED',
      allocations: [],
    },
    allocations: [],
  };
  const accountFindFirst = vi.fn();
  const tx = {
    refund: { findFirst: vi.fn().mockResolvedValue(legacyRefund) },
    financialAccount: { findFirst: accountFindFirst },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.completeRefund('SHOP_A', 'REFUND_LEGACY_IRR', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_REFUND_ALLOCATION' });

  expect(accountFindFirst).not.toHaveBeenCalled();
});

it('requires explicit order allocation details before refunding a payment linked to orders', async () => {
  const tx = {
    refund: { findFirst: vi.fn().mockResolvedValue(null) },
    payment: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'PAYMENT_LINKED',
        amount: new Prisma.Decimal('100.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        status: 'CAPTURED',
        allocations: [{
          id: 'PAYMENT_ALLOCATION_1',
          allocatedAmount: new Prisma.Decimal('100.00'),
          amountUnit: 'TOMAN',
        }],
      }),
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.requestRefund(
    'SHOP_A', 'USER_A', 'PAYMENT_LINKED', '25.00', 'Customer return', 'refund-allocation-required-1',
  )).rejects.toMatchObject({ code: 'REFUND_ALLOCATION_REQUIRED' });
});


it('blocks refund completion when a prior completed IRR refund has an unknown amount unit', async () => {
  const refund = {
    id: 'REFUND_NEW',
    shopId: 'SHOP_A',
    paymentId: 'PAYMENT_1',
    amount: new Prisma.Decimal('10.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    reason: 'Customer return',
    status: 'REQUESTED',
    payment: {
      id: 'PAYMENT_1',
      amount: new Prisma.Decimal('100.00'),
      amountUnit: 'TOMAN',
      currencyCode: 'IRR',
      status: 'CAPTURED',
      financialAccountId: 'CASH_1',
      allocations: [],
    },
    allocations: [],
  };
  const findFirst = vi.fn()
    .mockResolvedValueOnce(refund)
    .mockResolvedValueOnce({ id: 'REFUND_LEGACY', amountUnit: null });
  const accountFindFirst = vi.fn();
  const tx = {
    refund: { findFirst, updateMany: vi.fn() },
    financialAccount: { findFirst: accountFindFirst },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.completeRefund('SHOP_A', 'REFUND_NEW', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_REFUND_ALLOCATION' });
  expect(findFirst).toHaveBeenNthCalledWith(2, {
    where: {
      shopId: 'SHOP_A',
      paymentId: 'PAYMENT_1',
      status: 'COMPLETED',
      OR: [
        { currencyCode: { not: 'IRR' } },
        { amountUnit: null },
        { amountUnit: { not: 'TOMAN' } },
      ],
    },
    select: { id: true },
  });
  expect(accountFindFirst).not.toHaveBeenCalled();
  expect(tx.refund.updateMany).not.toHaveBeenCalled();
});

it('completes a refund once, posts an idempotent treasury payment, and recalculates the order net of refunds', async () => {
    const orderUpdate = vi.fn().mockResolvedValue({});
    const refund = {
      id: 'REFUND_COMPLETE_1',
      shopId: 'SHOP_A',
      paymentId: 'PAYMENT_1',
      amount: new Prisma.Decimal('25.00'),
      amountUnit: 'TOMAN',
      currencyCode: 'IRR',
      reason: 'Customer return',
      status: 'REQUESTED',
      payment: {
        id: 'PAYMENT_1',
        amount: new Prisma.Decimal('100.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        status: 'CAPTURED',
        financialAccountId: 'CASH_1',
        allocations: [{
          id: 'PAYMENT_ALLOCATION_1',
          orderId: 'ORDER_1',
          allocatedAmount: new Prisma.Decimal('100.00'),
          amountUnit: 'TOMAN',
        }],
      },
      allocations: [{
        paymentAllocationId: 'PAYMENT_ALLOCATION_1',
        amount: new Prisma.Decimal('25.00'),
        amountUnit: 'TOMAN',
        paymentAllocation: { id: 'PAYMENT_ALLOCATION_1', orderId: 'ORDER_1', amountUnit: 'TOMAN' },
      }],
    };
    const tx = {
      refund: {
        findFirst: vi.fn().mockResolvedValueOnce(refund).mockResolvedValueOnce(null).mockResolvedValueOnce({ ...refund, status: 'COMPLETED' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('25.00') } }),
        findFirstOrThrow: vi.fn().mockResolvedValue({ ...refund, status: 'COMPLETED' }),
      },
      financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1' }) },
      treasuryMovement: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'MOVEMENT_REFUND_1' }),
      },
      payment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      paymentAllocation: {
        findFirst: vi.fn().mockResolvedValue(null),
        aggregate: vi.fn().mockResolvedValue({ _sum: { allocatedAmount: new Prisma.Decimal('100.00') } }),
      },
      refundAllocation: {
        findFirst: vi.fn().mockResolvedValue(null),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('25.00') } }),
      },
      order: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'ORDER_1',
          total: new Prisma.Decimal('100.00'),
          currencyCode: 'IRR',
          amountUnit: 'TOMAN',
        }),
        update: orderUpdate,
      },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await service.completeRefund('SHOP_A', 'REFUND_COMPLETE_1', 'USER_A');

    expect(tx.treasuryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        movementType: 'PAY',
        fromFinancialAccountId: 'CASH_1',
        amount: refund.amount,
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        referenceType: 'REFUND',
        referenceId: 'REFUND_COMPLETE_1',
        idempotencyKey: 'refund-completion:REFUND_COMPLETE_1',
        status: 'POSTED',
      }),
    });
    expect(tx.payment.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'PARTIALLY_REFUNDED' },
    }));
    expect(orderUpdate).toHaveBeenCalledWith({
      where: { id: 'ORDER_1' },
      data: { paymentStatus: 'PARTIALLY_PAID' },
    });
  });

it('marks an order fully refunded when its entire captured payment is returned', async () => {
    const orderUpdate = vi.fn().mockResolvedValue({});
    const refund = {
      id: 'REFUND_COMPLETE_1',
      shopId: 'SHOP_A',
      paymentId: 'PAYMENT_1',
      amount: new Prisma.Decimal('100.00'),
      amountUnit: 'TOMAN',
      currencyCode: 'IRR',
      reason: 'Customer return',
      status: 'REQUESTED',
      payment: {
        id: 'PAYMENT_1',
        amount: new Prisma.Decimal('100.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        status: 'CAPTURED',
        financialAccountId: 'CASH_1',
        allocations: [{
          id: 'PAYMENT_ALLOCATION_1',
          orderId: 'ORDER_1',
          allocatedAmount: new Prisma.Decimal('100.00'),
          amountUnit: 'TOMAN',
        }],
      },
      allocations: [{
        paymentAllocationId: 'PAYMENT_ALLOCATION_1',
        amount: new Prisma.Decimal('100.00'),
        amountUnit: 'TOMAN',
        paymentAllocation: { id: 'PAYMENT_ALLOCATION_1', orderId: 'ORDER_1', amountUnit: 'TOMAN' },
      }],
    };
    const tx = {
      refund: {
        findFirst: vi.fn().mockResolvedValueOnce(refund).mockResolvedValueOnce(null).mockResolvedValueOnce({ ...refund, status: 'COMPLETED' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('100.00') } }),
        findFirstOrThrow: vi.fn().mockResolvedValue({ ...refund, status: 'COMPLETED' }),
      },
      financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1' }) },
      treasuryMovement: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'MOVEMENT_REFUND_1' }),
      },
      payment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      paymentAllocation: {
        findFirst: vi.fn().mockResolvedValue(null),
        aggregate: vi.fn().mockResolvedValue({ _sum: { allocatedAmount: new Prisma.Decimal('100.00') } }),
      },
      refundAllocation: {
        findFirst: vi.fn().mockResolvedValue(null),
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('100.00') } }),
      },
      order: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'ORDER_1',
          total: new Prisma.Decimal('100.00'),
          currencyCode: 'IRR',
          amountUnit: 'TOMAN',
        }),
        update: orderUpdate,
      },
    };
    const prisma = {
      $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
    } as unknown as PrismaClient;
    const service = new PaymentsService(prisma);

    await service.completeRefund('SHOP_A', 'REFUND_COMPLETE_1', 'USER_A');

    expect(tx.treasuryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        movementType: 'PAY',
        fromFinancialAccountId: 'CASH_1',
        amount: refund.amount,
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        referenceType: 'REFUND',
        referenceId: 'REFUND_COMPLETE_1',
        idempotencyKey: 'refund-completion:REFUND_COMPLETE_1',
        status: 'POSTED',
      }),
    });
    expect(tx.payment.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'REFUNDED' },
    }));
    expect(orderUpdate).toHaveBeenCalledWith({
      where: { id: 'ORDER_1' },
      data: { paymentStatus: 'REFUNDED' },
    });
  });


it('retries serializable refund requests after a Prisma transaction conflict', async () => {
  const createdRefund = { id: 'REFUND_RETRY', requestHash: 'retry-hash' };
  const tx = {
    refund: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('0') } }),
      create: vi.fn().mockResolvedValue(createdRefund),
    },
    payment: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'PAYMENT_RETRY',
        amount: new Prisma.Decimal('100.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        status: 'CAPTURED',
        allocations: [],
      }),
    },
  };
  const conflict = new Prisma.PrismaClientKnownRequestError('Serialization conflict', {
    code: 'P2034',
    clientVersion: 'test',
  });
  const transaction = vi.fn()
    .mockRejectedValueOnce(conflict)
    .mockImplementationOnce((callback: (client: unknown) => unknown) => callback(tx));
  const prisma = { $transaction: transaction } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.requestRefund(
    'SHOP_A', 'USER_A', 'PAYMENT_RETRY', '10.00', 'Retry after conflict', 'refund-retry-1',
  )).resolves.toEqual(createdRefund);

  expect(transaction).toHaveBeenCalledTimes(2);
});

it('accepts valid decimal amounts in refund allocations', async () => {
  const createdRefund = { id: 'REFUND_DECIMAL', amount: new Prisma.Decimal('12.3456') };
  const createMany = vi.fn().mockResolvedValue({ count: 1 });
  const tx = {
    refund: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('0') } }),
      create: vi.fn().mockResolvedValue(createdRefund),
      findFirstOrThrow: vi.fn().mockResolvedValue(createdRefund),
    },
    payment: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'PAYMENT_DECIMAL',
        amount: new Prisma.Decimal('100.0000'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        status: 'CAPTURED',
        allocations: [{
          id: 'PAYMENT_ALLOCATION_DECIMAL',
          allocatedAmount: new Prisma.Decimal('100.0000'),
          amountUnit: 'TOMAN',
        }],
      }),
    },
    refundAllocation: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('0') } }),
      createMany,
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await service.requestRefund(
    'SHOP_A',
    'USER_A',
    'PAYMENT_DECIMAL',
    '12.3456',
    'Decimal refund',
    'refund-decimal-valid-1',
    [{ paymentAllocationId: 'PAYMENT_ALLOCATION_DECIMAL', amount: '12.3456' }],
  );

  expect(createMany).toHaveBeenCalledWith({
    data: [{
      shopId: 'SHOP_A',
      refundId: 'REFUND_DECIMAL',
      paymentAllocationId: 'PAYMENT_ALLOCATION_DECIMAL',
      amount: new Prisma.Decimal('12.3456'),
      amountUnit: 'TOMAN',
    }],
  });
});

it('rejects refund allocation amounts with more than four fractional digits', async () => {
  const refundCreate = vi.fn();
  const tx = {
    refund: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: refundCreate,
    },
    payment: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'PAYMENT_DECIMAL',
        amount: new Prisma.Decimal('100.0000'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        status: 'CAPTURED',
        allocations: [{
          id: 'PAYMENT_ALLOCATION_DECIMAL',
          allocatedAmount: new Prisma.Decimal('100.0000'),
          amountUnit: 'TOMAN',
        }],
      }),
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.requestRefund(
    'SHOP_A',
    'USER_A',
    'PAYMENT_DECIMAL',
    '12.34',
    'Invalid precision',
    'refund-decimal-invalid-1',
    [{ paymentAllocationId: 'PAYMENT_ALLOCATION_DECIMAL', amount: '12.34567' }],
  )).rejects.toMatchObject({ code: 'INVALID_PAYMENT_AMOUNT' });

  expect(refundCreate).not.toHaveBeenCalled();
});


it('includes completed refunds when recalculating an order after a later payment capture', async () => {
  const orderUpdate = vi.fn().mockResolvedValue({});
  const paymentAllocationAggregate = vi.fn().mockResolvedValue({
    _sum: { allocatedAmount: new Prisma.Decimal('120.00') },
  });
  const refundAllocationAggregate = vi.fn().mockResolvedValue({
    _sum: { amount: new Prisma.Decimal('40.00') },
  });
  const payment = {
    id: 'PAYMENT_LATER',
    shopId: 'SHOP_A',
    method: 'CASH',
    status: 'PENDING',
    amount: new Prisma.Decimal('20.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    financialAccountId: 'CASH_1',
    allocations: [{
      id: 'ALLOCATION_LATER',
      orderId: 'ORDER_WITH_REFUND',
      amountUnit: 'TOMAN',
    }],
  };
  const tx = {
    payment: {
      findFirst: vi.fn().mockResolvedValue(payment),
      update: vi.fn().mockResolvedValue({ ...payment, status: 'CAPTURED' }),
    },
    financialAccount: {
      findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1', currencyCode: 'IRR' }),
    },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'MOVEMENT_LATER',
        status: 'POSTED',
        movementType: 'RECEIVE',
        fromFinancialAccountId: null,
        toFinancialAccountId: 'CASH_1',
        amount: new Prisma.Decimal('20.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        referenceType: 'PAYMENT',
        referenceId: 'PAYMENT_LATER',
      }),
      create: vi.fn(),
    },
    order: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_WITH_REFUND',
        total: new Prisma.Decimal('100.00'),
        currencyCode: 'IRR',
        amountUnit: 'TOMAN',
      }),
      update: orderUpdate,
    },
    paymentAllocation: { findFirst: vi.fn().mockResolvedValue(null), aggregate: paymentAllocationAggregate },
    refundAllocation: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: refundAllocationAggregate,
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await service.captureManual('SHOP_A', 'PAYMENT_LATER', 'USER_A');

  expect(tx.refundAllocation.findFirst).toHaveBeenCalledWith({
    where: {
      shopId: 'SHOP_A',
      paymentAllocation: { is: { orderId: 'ORDER_WITH_REFUND' } },
      OR: [
        { amountUnit: null },
        { amountUnit: { not: 'TOMAN' } },
        { refund: { is: { currencyCode: { not: 'IRR' } } } },
        { refund: { is: { amountUnit: null } } },
        { refund: { is: { amountUnit: { not: 'TOMAN' } } } },
      ],
      refund: { is: { status: 'COMPLETED' } },
    },
    select: { id: true },
  });
  expect(refundAllocationAggregate).toHaveBeenCalledWith({
    where: {
      shopId: 'SHOP_A',
      amountUnit: 'TOMAN',
      paymentAllocation: { is: { orderId: 'ORDER_WITH_REFUND' } },
      refund: { is: { status: 'COMPLETED', currencyCode: 'IRR', amountUnit: 'TOMAN' } },
    },
    _sum: { amount: true },
  });
  expect(orderUpdate).toHaveBeenCalledWith({
    where: { id: 'ORDER_WITH_REFUND' },
    data: { paymentStatus: 'PARTIALLY_PAID' },
  });
});


it('does not accept a concurrent refund completion without rechecking its treasury movement', async () => {
  const pendingRefund = {
    id: 'REFUND_RACE',
    shopId: 'SHOP_A',
    amount: new Prisma.Decimal('30.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    status: 'REQUESTED',
    payment: {
      financialAccountId: 'CASH_1',
      currencyCode: 'IRR',
      amountUnit: 'TOMAN',
      status: 'CAPTURED',
      allocations: [],
    },
    allocations: [],
  };
  const tx = {
    refund: {
      findFirst: vi.fn()
        .mockResolvedValueOnce(pendingRefund)
        .mockResolvedValueOnce(null),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1', currencyCode: 'IRR' }) },
    treasuryMovement: { findFirst: vi.fn() },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.completeRefund('SHOP_A', 'REFUND_RACE', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });
  expect(tx.treasuryMovement.findFirst).not.toHaveBeenCalled();
});

it('verifies the posted treasury movement before treating a completed refund as idempotent', async () => {
  const completedRefund = {
    id: 'REFUND_ALREADY_COMPLETED',
    shopId: 'SHOP_A',
    amount: new Prisma.Decimal('30.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    status: 'COMPLETED',
    payment: { financialAccountId: 'CASH_1' },
  };
  const movement = {
    status: 'POSTED',
    movementType: 'PAY',
    fromFinancialAccountId: 'CASH_1',
    toFinancialAccountId: null,
    amount: new Prisma.Decimal('30.00'),
    currencyCode: 'IRR',
    amountUnit: 'TOMAN',
    referenceType: 'REFUND',
    referenceId: 'REFUND_ALREADY_COMPLETED',
  };
  const tx = {
    refund: { findFirst: vi.fn().mockResolvedValue(completedRefund) },
    treasuryMovement: { findFirst: vi.fn().mockResolvedValue(movement) },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.completeRefund('SHOP_A', 'REFUND_ALREADY_COMPLETED', 'USER_A'))
    .resolves.toEqual(completedRefund);
  expect(tx.treasuryMovement.findFirst).toHaveBeenCalledWith({
    where: {
      shopId: 'SHOP_A',
      idempotencyKey: 'refund-completion:REFUND_ALREADY_COMPLETED',
    },
  });
});

it('rejects a completed refund whose treasury movement also credits another account', async () => {
  const completedRefund = {
    id: 'REFUND_ALREADY_COMPLETED',
    shopId: 'SHOP_A',
    amount: new Prisma.Decimal('30.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    status: 'COMPLETED',
    payment: { financialAccountId: 'CASH_1' },
  };
  const tx = {
    refund: { findFirst: vi.fn().mockResolvedValue(completedRefund) },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue({
        status: 'POSTED',
        movementType: 'PAY',
        fromFinancialAccountId: 'CASH_1',
        toFinancialAccountId: 'BANK_2',
        amount: new Prisma.Decimal('30.00'),
        currencyCode: 'IRR',
        amountUnit: 'TOMAN',
        referenceType: 'REFUND',
        referenceId: 'REFUND_ALREADY_COMPLETED',
      }),
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.completeRefund('SHOP_A', 'REFUND_ALREADY_COMPLETED', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });
});

it('rejects a completed refund that has no matching posted treasury movement', async () => {
  const completedRefund = {
    id: 'REFUND_ALREADY_COMPLETED',
    shopId: 'SHOP_A',
    amount: new Prisma.Decimal('30.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    status: 'COMPLETED',
    payment: { financialAccountId: 'CASH_1' },
  };
  const tx = {
    refund: { findFirst: vi.fn().mockResolvedValue(completedRefund) },
    treasuryMovement: { findFirst: vi.fn().mockResolvedValue(null) },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.completeRefund('SHOP_A', 'REFUND_ALREADY_COMPLETED', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });
});


it('rejects an already captured payment when its treasury movement is missing', async () => {
  const payment = {
    id: 'PAYMENT_CAPTURED',
    status: 'CAPTURED',
    amount: new Prisma.Decimal('50.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    financialAccountId: 'CASH_1',
    allocations: [],
  };
  const movementFindFirst = vi.fn().mockResolvedValue(null);
  const tx = {
    payment: { findFirst: vi.fn().mockResolvedValue(payment) },
    treasuryMovement: { findFirst: movementFindFirst },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.captureManual('SHOP_A', 'PAYMENT_CAPTURED', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });

  expect(movementFindFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { shopId: 'SHOP_A', idempotencyKey: 'payment-capture:PAYMENT_CAPTURED' },
  }));
});

it('rejects an already captured payment when its treasury movement does not match', async () => {
  const payment = {
    id: 'PAYMENT_CAPTURED',
    status: 'CAPTURED',
    amount: new Prisma.Decimal('50.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    financialAccountId: 'CASH_1',
    allocations: [],
  };
  const tx = {
    payment: { findFirst: vi.fn().mockResolvedValue(payment) },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'MOVEMENT_WRONG',
        status: 'POSTED',
        movementType: 'RECEIVE',
        fromFinancialAccountId: null,
        toFinancialAccountId: 'CASH_1',
        amount: new Prisma.Decimal('500.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        referenceType: 'PAYMENT',
        referenceId: 'PAYMENT_CAPTURED',
      }),
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.captureManual('SHOP_A', 'PAYMENT_CAPTURED', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });
});

it('does not capture a pending payment when an existing treasury movement is inconsistent', async () => {
  const payment = {
    id: 'PAYMENT_PENDING',
    status: 'PENDING',
    method: 'CASH',
    amount: new Prisma.Decimal('50.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    financialAccountId: 'CASH_1',
    allocations: [],
  };
  const paymentUpdate = vi.fn();
  const movementCreate = vi.fn();
  const tx = {
    payment: {
      findFirst: vi.fn().mockResolvedValue(payment),
      update: paymentUpdate,
    },
    financialAccount: {
      findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1', currencyCode: 'IRR' }),
    },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'MOVEMENT_WRONG',
        status: 'DRAFT',
        movementType: 'RECEIVE',
        fromFinancialAccountId: null,
        toFinancialAccountId: 'CASH_1',
        amount: new Prisma.Decimal('50.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        referenceType: 'PAYMENT',
        referenceId: 'PAYMENT_PENDING',
      }),
      create: movementCreate,
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.captureManual('SHOP_A', 'PAYMENT_PENDING', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });

  expect(paymentUpdate).not.toHaveBeenCalled();
  expect(movementCreate).not.toHaveBeenCalled();
});


it('recalculates only the order allocations included in a multi-order refund', async () => {
  const orderUpdate = vi.fn().mockResolvedValue({});
  const refund = {
    id: 'REFUND_MULTI_ORDER',
    shopId: 'SHOP_A',
    paymentId: 'PAYMENT_MULTI_ORDER',
    amount: new Prisma.Decimal('25.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    reason: 'Partial return for first order',
    status: 'REQUESTED',
    payment: {
      id: 'PAYMENT_MULTI_ORDER',
      amount: new Prisma.Decimal('150.00'),
      amountUnit: 'TOMAN',
      currencyCode: 'IRR',
      status: 'CAPTURED',
      financialAccountId: 'CASH_1',
      allocations: [
        { id: 'PAY_ALLOC_ORDER_1', orderId: 'ORDER_1', allocatedAmount: new Prisma.Decimal('100.00'), amountUnit: 'TOMAN' },
        { id: 'PAY_ALLOC_ORDER_2', orderId: 'ORDER_2', allocatedAmount: new Prisma.Decimal('50.00'), amountUnit: 'TOMAN' },
      ],
    },
    allocations: [{
      paymentAllocationId: 'PAY_ALLOC_ORDER_1',
      amount: new Prisma.Decimal('25.00'),
      amountUnit: 'TOMAN',
      paymentAllocation: { id: 'PAY_ALLOC_ORDER_1', orderId: 'ORDER_1', amountUnit: 'TOMAN' },
    }],
  };
  const tx = {
    refund: {
      findFirst: vi.fn().mockResolvedValueOnce(refund).mockResolvedValueOnce(null).mockResolvedValueOnce({ ...refund, status: 'COMPLETED' }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('25.00') } }),
      findFirstOrThrow: vi.fn().mockResolvedValue({ ...refund, status: 'COMPLETED' }),
    },
    financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1' }) },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'MOVEMENT_MULTI_ORDER_REFUND' }),
    },
    payment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    paymentAllocation: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn().mockResolvedValue({ _sum: { allocatedAmount: new Prisma.Decimal('100.00') } }),
    },
    refundAllocation: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('25.00') } }),
    },
    order: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_1',
        total: new Prisma.Decimal('100.00'),
        currencyCode: 'IRR',
        amountUnit: 'TOMAN',
      }),
      update: orderUpdate,
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await service.completeRefund('SHOP_A', 'REFUND_MULTI_ORDER', 'USER_A');

  expect(tx.order.findFirst).toHaveBeenCalledTimes(1);
  expect(tx.order.findFirst).toHaveBeenCalledWith({
    where: { id: 'ORDER_1', shopId: 'SHOP_A' },
    select: { id: true, total: true, currencyCode: true, amountUnit: true },
  });
  expect(orderUpdate).toHaveBeenCalledTimes(1);
  expect(orderUpdate).toHaveBeenCalledWith({
    where: { id: 'ORDER_1' },
    data: { paymentStatus: 'PARTIALLY_PAID' },
  });
});

it('rejects capture when an allocated order has an incompatible amount unit', async () => {
  const payment = {
    id: 'PAYMENT_MISMATCH',
    shopId: 'SHOP_A',
    method: 'CASH',
    status: 'PENDING',
    amount: new Prisma.Decimal('100.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    financialAccountId: 'CASH_1',
    allocations: [{ id: 'ALLOC_1', orderId: 'ORDER_1', amountUnit: 'TOMAN' }],
  };
  const orderUpdate = vi.fn();
  const tx = {
    payment: {
      findFirst: vi.fn().mockResolvedValue(payment),
      update: vi.fn().mockResolvedValue({ ...payment, status: 'CAPTURED' }),
    },
    financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1', currencyCode: 'IRR' }) },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    },
    order: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_1',
        total: new Prisma.Decimal('100.00'),
        currencyCode: 'IRR',
        amountUnit: 'RIAL',
      }),
      update: orderUpdate,
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.captureManual('SHOP_A', 'PAYMENT_MISMATCH', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });
  expect(orderUpdate).not.toHaveBeenCalled();
});


it('blocks a new refund when an existing reservation has an unknown IRR amount unit', async () => {
  const refundCreate = vi.fn();
  const ambiguous = { id: 'REFUND_LEGACY', amountUnit: null };
  const refundFindFirst = vi.fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(ambiguous);
  const tx = {
    refund: {
      findFirst: refundFindFirst,
      aggregate: vi.fn(),
      create: refundCreate,
    },
    payment: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'PAYMENT_1',
        amount: new Prisma.Decimal('100.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        status: 'CAPTURED',
        allocations: [],
      }),
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.requestRefund(
    'SHOP_A', 'USER_A', 'PAYMENT_1', '10.00', 'Customer return', 'refund-legacy-reservation-1',
  )).rejects.toMatchObject({ code: 'INVALID_REFUND_ALLOCATION' });

  expect(refundFindFirst).toHaveBeenNthCalledWith(2, {
    where: {
      shopId: 'SHOP_A',
      paymentId: 'PAYMENT_1',
      status: { in: ['REQUESTED', 'PENDING', 'COMPLETED'] },
      OR: [
        { currencyCode: { not: 'IRR' } },
        { amountUnit: null },
        { amountUnit: { not: 'TOMAN' } },
      ],
    },
    select: { id: true },
  });
  expect(tx.refund.aggregate).not.toHaveBeenCalled();
  expect(refundCreate).not.toHaveBeenCalled();
});


it('blocks a new refund when a prior IRR refund allocation has an unknown unit', async () => {
  const refundCreate = vi.fn();
  const refundAllocationAggregate = vi.fn();
  const refundAllocationFindFirst = vi.fn().mockResolvedValue({ id: 'LEGACY_REFUND_ALLOCATION' });
  const tx = {
    refund: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: refundCreate,
    },
    payment: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'PAYMENT_ALLOCATED',
        amount: new Prisma.Decimal('100.00'),
        amountUnit: 'TOMAN',
        currencyCode: 'IRR',
        status: 'CAPTURED',
        allocations: [{
          id: 'PAYMENT_ALLOCATION_1',
          allocatedAmount: new Prisma.Decimal('100.00'),
          amountUnit: 'TOMAN',
        }],
      }),
    },
    refundAllocation: {
      findFirst: refundAllocationFindFirst,
      aggregate: refundAllocationAggregate,
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.requestRefund(
    'SHOP_A', 'USER_A', 'PAYMENT_ALLOCATED', '10.00', 'Customer return', 'refund-legacy-allocation-1',
    [{ paymentAllocationId: 'PAYMENT_ALLOCATION_1', amount: '10.00' }],
  )).rejects.toMatchObject({ code: 'INVALID_REFUND_ALLOCATION' });

  expect(refundAllocationFindFirst).toHaveBeenCalledWith({
    where: {
      shopId: 'SHOP_A',
      paymentAllocationId: 'PAYMENT_ALLOCATION_1',
      refund: { is: { status: { in: ['REQUESTED', 'PENDING', 'COMPLETED'] } } },
      OR: [{ amountUnit: null }, { amountUnit: { not: 'TOMAN' } }],
    },
    select: { id: true },
  });
  expect(refundAllocationAggregate).not.toHaveBeenCalled();
  expect(refundCreate).not.toHaveBeenCalled();
});


it('blocks order balance recalculation when a completed refund allocation has another currency', async () => {
  const refund = {
    id: 'REFUND_CURRENCY_AUDIT',
    shopId: 'SHOP_A',
    paymentId: 'PAYMENT_CURRENCY_AUDIT',
    amount: new Prisma.Decimal('10.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    reason: 'Currency audit',
    status: 'REQUESTED',
    payment: {
      id: 'PAYMENT_CURRENCY_AUDIT',
      amount: new Prisma.Decimal('100.00'),
      amountUnit: 'TOMAN',
      currencyCode: 'IRR',
      status: 'CAPTURED',
      financialAccountId: 'CASH_1',
      allocations: [{
        id: 'PAYMENT_ALLOCATION_CURRENCY_AUDIT',
        orderId: 'ORDER_CURRENCY_AUDIT',
        allocatedAmount: new Prisma.Decimal('100.00'),
        amountUnit: 'TOMAN',
      }],
    },
    allocations: [{
      paymentAllocationId: 'PAYMENT_ALLOCATION_CURRENCY_AUDIT',
      amount: new Prisma.Decimal('10.00'),
      amountUnit: 'TOMAN',
      paymentAllocation: {
        id: 'PAYMENT_ALLOCATION_CURRENCY_AUDIT',
        orderId: 'ORDER_CURRENCY_AUDIT',
        amountUnit: 'TOMAN',
      },
    }],
  };
  const orderUpdate = vi.fn();
  const refundAllocationAggregate = vi.fn();
  const tx = {
    refund: {
      findFirst: vi.fn().mockResolvedValueOnce(refund).mockResolvedValueOnce(null),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('10.00') } }),
      findFirstOrThrow: vi.fn(),
    },
    financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1', currencyCode: 'IRR' }) },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    },
    payment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    paymentAllocation: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn().mockResolvedValue({ _sum: { allocatedAmount: new Prisma.Decimal('100.00') } }),
    },
    refundAllocation: {
      findFirst: vi.fn().mockResolvedValue({ id: 'LEGACY_FOREIGN_CURRENCY_REFUND_ALLOCATION' }),
      aggregate: refundAllocationAggregate,
    },
    order: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_CURRENCY_AUDIT',
        total: new Prisma.Decimal('100.00'),
        currencyCode: 'IRR',
        amountUnit: 'TOMAN',
      }),
      update: orderUpdate,
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.completeRefund('SHOP_A', 'REFUND_CURRENCY_AUDIT', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_REFUND_ALLOCATION' });

  expect(refundAllocationAggregate).not.toHaveBeenCalled();
  expect(orderUpdate).not.toHaveBeenCalled();
});


it('blocks capture balance recalculation when a completed order refund has an unknown currency unit', async () => {
  const payment = {
    id: 'PAYMENT_CAPTURE_AUDIT',
    status: 'PENDING',
    method: 'CASH',
    amount: new Prisma.Decimal('100.00'),
    amountUnit: 'TOMAN',
    currencyCode: 'IRR',
    financialAccountId: 'CASH_1',
    allocations: [{
      id: 'ALLOCATION_CAPTURE_AUDIT',
      orderId: 'ORDER_CAPTURE_AUDIT',
      amountUnit: 'TOMAN',
    }],
  };
  const paymentUpdate = vi.fn();
  const orderUpdate = vi.fn();
  const refundAllocationAggregate = vi.fn();
  const tx = {
    payment: {
      findFirst: vi.fn().mockResolvedValue(payment),
      update: paymentUpdate,
    },
    financialAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'CASH_1', currencyCode: 'IRR' }) },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    },
    order: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_CAPTURE_AUDIT',
        total: new Prisma.Decimal('100.00'),
        currencyCode: 'IRR',
        amountUnit: 'TOMAN',
      }),
      update: orderUpdate,
    },
    paymentAllocation: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn().mockResolvedValue({ _sum: { allocatedAmount: new Prisma.Decimal('100.00') } }),
    },
    refundAllocation: {
      findFirst: vi.fn().mockResolvedValue({ id: 'AMBIGUOUS_REFUND_ALLOCATION' }),
      aggregate: refundAllocationAggregate,
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.captureManual('SHOP_A', 'PAYMENT_CAPTURE_AUDIT', 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_REFUND_ALLOCATION' });

  expect(refundAllocationAggregate).not.toHaveBeenCalled();
  expect(orderUpdate).not.toHaveBeenCalled();
});

it('blocks capture balance recalculation when a captured allocation uses another currency', async () => {
  const orderUpdate = vi.fn();
  const allocationAggregate = vi.fn();
  const payment = {
    id: 'PAYMENT_CAPTURE_FOREIGN_ALLOCATION',
    status: 'PENDING',
    method: 'CASH',
    amount: new Prisma.Decimal('100.00'),
    amountUnit: null,
    currencyCode: 'USD',
    financialAccountId: 'CASH_USD',
    allocations: [{
      id: 'ALLOCATION_USD',
      orderId: 'ORDER_USD',
      amountUnit: null,
    }],
  };
  const ambiguousAllocationFindFirst = vi.fn().mockResolvedValue({
    id: 'LEGACY_EUR_ALLOCATION',
  });
  const tx = {
    payment: {
      findFirst: vi.fn().mockResolvedValue(payment),
      update: vi.fn().mockResolvedValue({ ...payment, status: 'CAPTURED' }),
    },
    financialAccount: {
      findFirst: vi.fn().mockResolvedValue({ id: 'CASH_USD', currencyCode: 'USD' }),
    },
    treasuryMovement: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    },
    order: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'ORDER_USD',
        total: new Prisma.Decimal('100.00'),
        currencyCode: 'USD',
        amountUnit: null,
      }),
      update: orderUpdate,
    },
    paymentAllocation: {
      findFirst: ambiguousAllocationFindFirst,
      aggregate: allocationAggregate,
    },
    refundAllocation: {
      findFirst: vi.fn().mockResolvedValue(null),
      aggregate: vi.fn(),
    },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: unknown) => unknown) => callback(tx)),
  } as unknown as PrismaClient;
  const service = new PaymentsService(prisma);

  await expect(service.captureManual('SHOP_A', payment.id, 'USER_A'))
    .rejects.toMatchObject({ code: 'INVALID_PAYMENT_STATE' });

  expect(ambiguousAllocationFindFirst).toHaveBeenCalledWith({
    where: {
      shopId: 'SHOP_A',
      orderId: 'ORDER_USD',
      payment: {
        is: {
          status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
          OR: [
            { currencyCode: { not: 'USD' } },
            { amountUnit: { not: null } },
          ],
        },
      },
      OR: [{ amountUnit: { not: null } }],
    },
    select: { id: true },
  });
  expect(allocationAggregate).not.toHaveBeenCalled();
  expect(orderUpdate).not.toHaveBeenCalled();
});
