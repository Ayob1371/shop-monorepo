import { createHash } from 'node:crypto';
import {
  AmountUnit,
  PaymentAttemptStatus,
  PaymentMethod,
  PaymentRecordStatus,
  RefundStatus,
  PaymentStatus as OrderPaymentStatus,
  Prisma,
  TreasuryMovementStatus,
  TreasuryMovementType,
  type PrismaClient,
} from '@prisma/client';
import { PaymentDomainError } from '../domain/errors';

export interface CreatePaymentIntentInput {
  method: PaymentMethod;
  amount: string;
  currencyCode: string;
  amountUnit?: AmountUnit | null;
  financialAccountId: string;
  orderId?: string;
  provider?: string;
  description?: string;
  idempotencyKey: string;
}

export class PaymentsService {
  constructor(private readonly prisma: PrismaClient) {}

  private parseAmount(raw: string): Prisma.Decimal {
    if (!/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/.test(raw)) {
      throw new PaymentDomainError('Amount must be a positive decimal with up to 4 fractional digits.', 'INVALID_PAYMENT_AMOUNT');
    }

    const amount = new Prisma.Decimal(raw);
    if (!amount.isFinite() || amount.lte(0)) {
      throw new PaymentDomainError('Payment amount must be greater than zero.', 'INVALID_PAYMENT_AMOUNT');
    }
    return amount;
  }

  private hash(value: unknown): string {
    return createHash('sha256').update(JSON.stringify(value)).digest('hex');
  }

  async createIntent(shopId: string, actorId: string, input: CreatePaymentIntentInput) {
    const supportedIntentMethods: PaymentMethod[] = [
      PaymentMethod.CASH,
      PaymentMethod.POS_CARD,
      PaymentMethod.GATEWAY,
      PaymentMethod.BANK_TRANSFER,
    ];
    if (!supportedIntentMethods.includes(input.method)) {
      throw new PaymentDomainError(
        'This payment method is not enabled in the current release.',
        'INVALID_PAYMENT_STATE',
      );
    }

    const amount = this.parseAmount(input.amount);
    const currencyCode = input.currencyCode.toUpperCase();
    if (currencyCode !== 'IRR' && input.amountUnit) {
      throw new PaymentDomainError('Rial/Toman amount units are only valid for IRR payments.', 'INVALID_PAYMENT_AMOUNT');
    }
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      throw new PaymentDomainError('Currency code must be a 3-letter ISO-style code.', 'INVALID_PAYMENT_AMOUNT');
    }
    if (!input.idempotencyKey.trim()) {
      throw new PaymentDomainError('Idempotency key is required.', 'IDEMPOTENCY_CONFLICT');
    }
    if (input.method === PaymentMethod.GATEWAY && !input.provider?.trim()) {
      throw new PaymentDomainError('A provider is required for gateway payments.', 'INVALID_PAYMENT_STATE');
    }

    const requestHash = this.hash({
      method: input.method,
      amount: amount.toFixed(4),
      currencyCode,
      amountUnit: input.amountUnit ?? null,
      financialAccountId: input.financialAccountId,
      orderId: input.orderId ?? null,
      provider: input.provider ?? null,
      description: input.description ?? null,
    });

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.payment.findFirst({
          where: { shopId, idempotencyKey: input.idempotencyKey },
          include: { allocations: true, attempts: true, refunds: true },
        });
        if (existing) {
          if (existing.requestHash !== requestHash) {
            throw new PaymentDomainError(
              'This idempotency key was already used with a different request.',
              'IDEMPOTENCY_CONFLICT',
            );
          }
          return existing;
        }

        const financialAccount = await tx.financialAccount.findFirst({
          where: {
            id: input.financialAccountId,
            shopId,
            isActive: true,
            currencyCode,
          },
        });
        if (!financialAccount) {
          throw new PaymentDomainError(
            'Active financial account for this shop and currency was not found.',
            'FINANCIAL_ACCOUNT_NOT_FOUND',
          );
        }

        if (input.orderId) {
          const order = await tx.order.findFirst({
            where: { id: input.orderId, shopId },
            select: { id: true, total: true, status: true, currencyCode: true, amountUnit: true },
          });
          if (!order || order.status === 'CANCELLED') {
            throw new PaymentDomainError('Order was not found or is not payable.', 'ORDER_NOT_FOUND');
          }
          // Legacy orders have no proven currency/unit; do not allocate to them.
          if (!order.currencyCode || order.currencyCode !== currencyCode) {
            throw new PaymentDomainError(
              'Order currency is not configured or does not match the payment currency.',
              'ORDER_CURRENCY_UNCONFIGURED',
            );
          }
          // For IRR, currency alone is insufficient: the numeric amount must
          // use the same explicit Rial/Toman unit as the order.
          if (currencyCode === 'IRR' && (!input.amountUnit || !order.amountUnit || input.amountUnit !== order.amountUnit)) {
            throw new PaymentDomainError(
              'Order and payment must have the same explicit Rial/Toman amount unit.',
              'ORDER_AMOUNT_UNIT_UNCONFIGURED',
            );
          }
          if (currencyCode !== 'IRR' && input.amountUnit) {
            throw new PaymentDomainError(
              'Rial/Toman amount units are only valid for IRR payments.',
              'INVALID_PAYMENT_AMOUNT',
            );
          }

          // Never combine allocations whose numeric denomination is unknown
          // or differs from this order. A legacy allocation blocks further
          // allocation until it has been audited rather than being ignored.
          if (currencyCode === 'IRR') {
            const ambiguousAllocation = await tx.paymentAllocation.findFirst({
              where: {
                shopId,
                orderId: input.orderId,
                OR: [
                  { amountUnit: null },
                  { amountUnit: { not: input.amountUnit! } },
                ],
                payment: {
                  is: { status: { in: [PaymentRecordStatus.PENDING, PaymentRecordStatus.CAPTURED] } },
                },
              },
              select: { id: true },
            });
            if (ambiguousAllocation) {
              throw new PaymentDomainError(
                'Existing order allocations contain an unknown or different amount unit.',
                'ORDER_AMOUNT_UNIT_UNCONFIGURED',
              );
            }
          }

          const allocated = await tx.paymentAllocation.aggregate({
            where: {
              shopId,
              orderId: input.orderId,
              ...(currencyCode === 'IRR' ? { amountUnit: input.amountUnit } : {}),
              payment: {
                is: { status: { in: [PaymentRecordStatus.PENDING, PaymentRecordStatus.CAPTURED] } },
              },
            },
            _sum: { allocatedAmount: true },
          });
          const alreadyReserved = allocated._sum.allocatedAmount ?? new Prisma.Decimal(0);
          if (alreadyReserved.plus(amount).greaterThan(order.total)) {
            throw new PaymentDomainError(
              'This payment would allocate more than the remaining order balance.',
              'ALLOCATION_EXCEEDS_ORDER',
            );
          }
        }

        const payment = await tx.payment.create({
          data: {
            shopId,
            method: input.method,
            amount,
            amountUnit: input.amountUnit ?? null,
            currencyCode,
            financialAccountId: financialAccount.id,
            provider: input.provider,
            idempotencyKey: input.idempotencyKey,
            requestHash,
            description: input.description,
            createdBy: actorId,
            occurredAt: new Date(),
          },
        });

        if (input.orderId) {
          await tx.paymentAllocation.create({
            data: {
              shopId,
              paymentId: payment.id,
              orderId: input.orderId,
              allocatedAmount: amount,
              amountUnit: input.amountUnit ?? null,
            },
          });
        }

        if (input.method === PaymentMethod.GATEWAY && input.provider) {
          await tx.paymentAttempt.create({
            data: {
              shopId,
              paymentId: payment.id,
              attemptNo: 1,
              provider: input.provider,
              status: PaymentAttemptStatus.STARTED,
            },
          });
        }

        return tx.payment.findFirstOrThrow({
          where: { id: payment.id, shopId },
          include: { allocations: true, attempts: true, refunds: true },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.payment.findFirst({
          where: { shopId, idempotencyKey: input.idempotencyKey },
          include: { allocations: true, attempts: true, refunds: true },
        });
        if (existing && existing.requestHash === requestHash) return existing;
        if (existing) {
          throw new PaymentDomainError('Idempotency key conflict.', 'IDEMPOTENCY_CONFLICT');
        }
      }
      throw error;
    }
  }

  async captureManual(shopId: string, paymentId: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { id: paymentId, shopId },
        include: { allocations: true },
      });
      if (!payment) {
        throw new PaymentDomainError('Payment was not found.', 'PAYMENT_NOT_FOUND');
      }
      const movementKey = 'payment-capture:' + payment.id;
      const findCaptureMovement = () => tx.treasuryMovement.findFirst({
        where: { shopId, idempotencyKey: movementKey },
        select: {
          id: true,
          status: true,
          movementType: true,
          fromFinancialAccountId: true,
          toFinancialAccountId: true,
          amount: true,
          amountUnit: true,
          currencyCode: true,
          referenceType: true,
          referenceId: true,
        },
      });
      const assertCaptureMovementMatches = (movement: Awaited<ReturnType<typeof findCaptureMovement>>) => {
        if (
          !movement ||
          movement.status !== TreasuryMovementStatus.POSTED ||
          movement.movementType !== TreasuryMovementType.RECEIVE ||
          movement.fromFinancialAccountId !== null ||
          movement.toFinancialAccountId !== payment.financialAccountId ||
          !movement.amount.equals(payment.amount) ||
          movement.amountUnit !== payment.amountUnit ||
          movement.currencyCode !== payment.currencyCode ||
          movement.referenceType !== 'PAYMENT' ||
          movement.referenceId !== payment.id
        ) {
          throw new PaymentDomainError(
            'Payment capture has no matching posted treasury movement.',
            'INVALID_PAYMENT_STATE',
          );
        }
      };

      if (payment.status === PaymentRecordStatus.CAPTURED) {
        assertCaptureMovementMatches(await findCaptureMovement());
        return payment;
      }
      if (payment.status !== PaymentRecordStatus.PENDING) {
        throw new PaymentDomainError('Only pending payments can be captured.', 'INVALID_PAYMENT_STATE');
      }
      const manualCaptureMethods: PaymentMethod[] = [
        PaymentMethod.CASH,
        PaymentMethod.POS_CARD,
        PaymentMethod.BANK_TRANSFER,
      ];
      if (!manualCaptureMethods.includes(payment.method)) {
        throw new PaymentDomainError(
          'This payment method must be confirmed by its provider or a dedicated adapter.',
          'INVALID_PAYMENT_STATE',
        );
      }
      if (!payment.financialAccountId) {
        throw new PaymentDomainError('Payment has no destination financial account.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
      }

      const account = await tx.financialAccount.findFirst({
        where: {
          id: payment.financialAccountId,
          shopId,
          isActive: true,
          currencyCode: payment.currencyCode,
        },
      });
      if (!account) {
        throw new PaymentDomainError('Destination financial account is not active for this shop.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
      }

      const existingMovement = await findCaptureMovement();
      if (existingMovement) {
        assertCaptureMovementMatches(existingMovement);
      }

      const captured = await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentRecordStatus.CAPTURED, capturedAt: new Date() },
        include: { allocations: true, attempts: true, refunds: true },
      });

      if (!existingMovement) {
        await tx.treasuryMovement.create({
          data: {
            shopId,
            movementType: TreasuryMovementType.RECEIVE,
            toFinancialAccountId: account.id,
            amount: payment.amount,
            amountUnit: payment.amountUnit,
            currencyCode: payment.currencyCode,
            referenceType: 'PAYMENT',
            referenceId: payment.id,
            idempotencyKey: movementKey,
            status: TreasuryMovementStatus.POSTED,
            reason: 'Captured ' + payment.method + ' payment',
            createdBy: actorId,
            occurredAt: new Date(),
            postedAt: new Date(),
          },
        });
      }

      for (const allocation of payment.allocations) {
        const order = await tx.order.findFirst({
          where: { id: allocation.orderId, shopId },
          select: { id: true, total: true, amountUnit: true, currencyCode: true },
        });
        if (!order || order.currencyCode !== payment.currencyCode || allocation.amountUnit !== order.amountUnit) {
          throw new PaymentDomainError(
            'A payment allocation references an order with an unknown or mismatched currency unit.',
            'INVALID_PAYMENT_STATE',
          );
        }

        const ambiguousOrderPaymentAllocation = await tx.paymentAllocation.findFirst({
          where: {
            shopId,
            orderId: order.id,
            payment: {
              is: {
                status: {
                  in: [
                    PaymentRecordStatus.CAPTURED,
                    PaymentRecordStatus.PARTIALLY_REFUNDED,
                    PaymentRecordStatus.REFUNDED,
                  ],
                },
                OR: [
                  { currencyCode: { not: order.currencyCode } },
                  ...(order.amountUnit !== null
                    ? [{ amountUnit: null }, { amountUnit: { not: order.amountUnit } }]
                    : [{ amountUnit: { not: null } }]),
                ],
              },
            },
            OR: [
              ...(order.amountUnit !== null
                ? [{ amountUnit: null }]
                : []),
              { amountUnit: { not: order.amountUnit } },
            ],
          },
          select: { id: true },
        });
        if (ambiguousOrderPaymentAllocation) {
          throw new PaymentDomainError(
            'Captured order allocations contain an unknown or inconsistent currency unit; audit them before recalculating the order balance.',
            'INVALID_PAYMENT_STATE',
          );
        }

        const paid = await tx.paymentAllocation.aggregate({
          where: {
            shopId,
            orderId: order.id,
            amountUnit: allocation.amountUnit,
            payment: {
              is: {
                currencyCode: order.currencyCode,
                amountUnit: order.amountUnit,
                status: {
                  in: [
                    PaymentRecordStatus.CAPTURED,
                    PaymentRecordStatus.PARTIALLY_REFUNDED,
                    PaymentRecordStatus.REFUNDED,
                  ],
                },
              },
            },
          },
          _sum: { allocatedAmount: true },
        });
        const ambiguousOrderRefund = await tx.refundAllocation.findFirst({
          where: {
            shopId,
            paymentAllocation: { is: { orderId: order.id } },
            OR: [
              ...(order.amountUnit !== null
                ? [{ amountUnit: null }]
                : []),
              { amountUnit: { not: order.amountUnit } },
              { refund: { is: { currencyCode: { not: order.currencyCode } } } },
              ...(order.amountUnit !== null
                ? [
                    { refund: { is: { amountUnit: null } } },
                    { refund: { is: { amountUnit: { not: order.amountUnit } } } },
                  ]
                : [{ refund: { is: { amountUnit: { not: null } } } }]),
            ],
            refund: { is: { status: RefundStatus.COMPLETED } },
          },
          select: { id: true },
        });
        if (ambiguousOrderRefund) {
          throw new PaymentDomainError(
            'Completed order refunds contain an unknown or inconsistent currency unit; audit them before recalculating the order balance.',
            'INVALID_REFUND_ALLOCATION',
          );
        }
        const refunded = await tx.refundAllocation.aggregate({
          where: {
            shopId,
            amountUnit: allocation.amountUnit,
            paymentAllocation: { is: { orderId: order.id } },
            refund: {
              is: {
                status: RefundStatus.COMPLETED,
                currencyCode: order.currencyCode,
                amountUnit: order.amountUnit,
              },
            },
          },
          _sum: { amount: true },
        });
        const grossPaid = paid._sum.allocatedAmount ?? new Prisma.Decimal(0);
        const netPaid = Prisma.Decimal.max(
          grossPaid.minus(refunded._sum.amount ?? new Prisma.Decimal(0)),
          new Prisma.Decimal(0),
        );
        await tx.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: grossPaid.greaterThanOrEqualTo(order.total) && netPaid.isZero()
              ? OrderPaymentStatus.REFUNDED
              : netPaid.isZero()
                ? OrderPaymentStatus.UNPAID
                : netPaid.greaterThanOrEqualTo(order.total)
                  ? OrderPaymentStatus.PAID
                  : OrderPaymentStatus.PARTIALLY_PAID,
          },
        });
      }

      return captured;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async requestRefund(shopId: string, actorId: string, paymentId: string, amountRaw: string, reason: string, idempotencyKey: string, allocations: Array<{ paymentAllocationId: string; amount: string }> = []) {
    const amount = this.parseAmount(amountRaw);
    const cleanReason = reason.trim();
    if (!cleanReason || !idempotencyKey.trim()) {
      throw new PaymentDomainError('Refund reason and idempotency key are required.', 'INVALID_PAYMENT_STATE');
    }
    const requestHash = this.hash({ paymentId, amount: amount.toFixed(4), reason: cleanReason, allocations: allocations.map(item => ({ paymentAllocationId: item.paymentAllocationId, amount: item.amount })).sort((a, b) => a.paymentAllocationId.localeCompare(b.paymentAllocationId)) });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.refund.findFirst({
          where: { shopId, idempotencyKey },
        });
        if (existing) {
          if (existing.requestHash !== requestHash) {
            throw new PaymentDomainError('Refund idempotency key conflict.', 'IDEMPOTENCY_CONFLICT');
          }
          return existing;
        }

        const payment = await tx.payment.findFirst({
          where: { id: paymentId, shopId },
          include: { allocations: true },
        });
        const refundableStatuses: PaymentRecordStatus[] = [
          PaymentRecordStatus.CAPTURED,
          PaymentRecordStatus.PARTIALLY_REFUNDED,
        ];
        if (!payment || !refundableStatuses.includes(payment.status)) {
          throw new PaymentDomainError('Only captured payments can be refunded.', 'INVALID_PAYMENT_STATE');
        }
        // Never create a new IRR refund when the source payment's numeric
        // denomination is unknown; the refund amount would be ambiguous.
        if (payment.currencyCode === 'IRR' && !payment.amountUnit) {
          throw new PaymentDomainError(
            'The source payment has no verified Rial/Toman unit and cannot be refunded safely.',
            'INVALID_PAYMENT_STATE',
          );
        }

        const sourceAllocations = payment.allocations ?? [];
        if (sourceAllocations.length > 0) {
          if (allocations.length === 0) {
            throw new PaymentDomainError('Refund allocations are required for a payment linked to orders.', 'REFUND_ALLOCATION_REQUIRED');
          }
          const uniqueAllocationIds = new Set(allocations.map(item => item.paymentAllocationId));
          if (uniqueAllocationIds.size !== allocations.length) {
            throw new PaymentDomainError('A payment allocation can appear only once in a refund.', 'INVALID_REFUND_ALLOCATION');
          }
          const requestedTotal = allocations.reduce((sum, item) => {
            if (!/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/.test(item.amount)) {
              throw new PaymentDomainError('Refund allocation amount is invalid.', 'INVALID_PAYMENT_AMOUNT');
            }
            const value = new Prisma.Decimal(item.amount);
            if (!value.isFinite() || value.lte(0)) {
              throw new PaymentDomainError('Refund allocation amount must be positive.', 'INVALID_PAYMENT_AMOUNT');
            }
            return sum.plus(value);
          }, new Prisma.Decimal(0));
          if (!requestedTotal.equals(amount)) {
            throw new PaymentDomainError('Refund allocations must add up exactly to the refund amount.', 'INVALID_REFUND_ALLOCATION');
          }
          for (const item of allocations) {
            const source = sourceAllocations.find(allocation => allocation.id === item.paymentAllocationId);
            if (!source) {
              throw new PaymentDomainError('Refund allocation does not belong to this payment.', 'INVALID_REFUND_ALLOCATION');
            }
            if (source.amountUnit !== payment.amountUnit) {
              throw new PaymentDomainError('Refund allocation unit does not match the source payment.', 'INVALID_REFUND_ALLOCATION');
            }
            if (payment.currencyCode === 'IRR') {
              const ambiguousPriorAllocation = await tx.refundAllocation.findFirst({
                where: {
                  shopId,
                  paymentAllocationId: source.id,
                  refund: { is: { status: { in: ['REQUESTED', 'PENDING', 'COMPLETED'] } } },
                  OR: [
                    { amountUnit: null },
                    { amountUnit: { not: source.amountUnit } },
                  ],
                },
                select: { id: true },
              });
              if (ambiguousPriorAllocation) {
                throw new PaymentDomainError(
                  'An existing refund allocation has an unknown or inconsistent amount unit; audit it before requesting another refund.',
                  'INVALID_REFUND_ALLOCATION',
                );
              }
            }
            const prior = await tx.refundAllocation.aggregate({
              where: {
                shopId,
                paymentAllocationId: source.id,
                amountUnit: source.amountUnit,
                refund: { is: { status: { in: ['REQUESTED', 'PENDING', 'COMPLETED'] } } },
              },
              _sum: { amount: true },
            });
            const reserved = prior._sum.amount ?? new Prisma.Decimal(0);
            if (reserved.plus(item.amount).greaterThan(source.allocatedAmount)) {
              throw new PaymentDomainError('Refund allocation exceeds the remaining amount allocated to this order.', 'REFUND_EXCEEDS_CAPTURED');
            }
          }
        } else if (allocations.length > 0) {
          throw new PaymentDomainError('Refund allocations were supplied for a payment with no order allocations.', 'INVALID_REFUND_ALLOCATION');
        }

        // Do not silently omit legacy reservations whose numeric denomination
        // is unknown or differs from the source payment. They may already
        // reserve part of the refundable balance.
        const ambiguousPriorRefund = await tx.refund.findFirst({
          where: {
            shopId,
            paymentId,
            status: { in: ['REQUESTED', 'PENDING', 'COMPLETED'] },
            OR: [
              { currencyCode: { not: payment.currencyCode } },
              ...(payment.currencyCode === 'IRR'
                ? [{ amountUnit: null }, { amountUnit: { not: payment.amountUnit! } }]
                : []),
            ],
          },
          select: { id: true },
        });
        if (ambiguousPriorRefund) {
          throw new PaymentDomainError(
            'An existing refund reservation has an unknown or inconsistent currency unit; audit it before requesting another refund.',
            'INVALID_REFUND_ALLOCATION',
          );
        }

        const priorRefunds = await tx.refund.aggregate({
          where: {
            shopId,
            paymentId,
            status: { in: ['REQUESTED', 'PENDING', 'COMPLETED'] },
            currencyCode: payment.currencyCode,
            amountUnit: payment.amountUnit,
          },
          _sum: { amount: true },
        });
        const alreadyReserved = priorRefunds._sum.amount ?? new Prisma.Decimal(0);
        if (alreadyReserved.plus(amount).greaterThan(payment.amount)) {
          throw new PaymentDomainError('Refund amount exceeds the captured amount remaining.', 'REFUND_EXCEEDS_CAPTURED');
        }

        const refund = await tx.refund.create({
          data: {
            shopId,
            paymentId,
            amount,
            amountUnit: payment.amountUnit,
            currencyCode: payment.currencyCode,
            reason: cleanReason,
            idempotencyKey,
            requestHash,
            requestedBy: actorId,
            status: RefundStatus.REQUESTED,
          },
        });
        if (allocations.length > 0) {
          await tx.refundAllocation.createMany({
            data: allocations.map(item => {
              const source = sourceAllocations.find(allocation => allocation.id === item.paymentAllocationId)!;
              return {
                shopId,
                refundId: refund.id,
                paymentAllocationId: source.id,
                amount: new Prisma.Decimal(item.amount),
                amountUnit: source.amountUnit,
              };
            }),
          });
        }
        if (allocations.length === 0) return refund;
        return tx.refund.findFirstOrThrow({
          where: { id: refund.id, shopId },
          include: { allocations: true },
        });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
          if (attempt < 2) {
            await new Promise(resolve => setTimeout(resolve, 10 * (attempt + 1)));
            continue;
          }
          throw new PaymentDomainError(
            'The refund request conflicted with another transaction. Please retry.',
            'INVALID_PAYMENT_STATE',
          );
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const existing = await this.prisma.refund.findFirst({ where: { shopId, idempotencyKey } });
          if (existing && existing.requestHash === requestHash) return existing;
          if (existing) {
            throw new PaymentDomainError('Refund idempotency key conflict.', 'IDEMPOTENCY_CONFLICT');
          }
        }
        throw error;
      }
    }
    throw new PaymentDomainError('Refund request could not be completed. Please retry.', 'INVALID_PAYMENT_STATE');
  }


  async completeRefund(shopId: string, refundId: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const refund = await tx.refund.findFirst({
        where: { id: refundId, shopId },
        include: {
          payment: { include: { allocations: true } },
          allocations: { include: { paymentAllocation: true } },
        },
      });
      if (!refund) {
        throw new PaymentDomainError('Refund was not found.', 'PAYMENT_NOT_FOUND');
      }
      if (refund.status === RefundStatus.COMPLETED) {
        const completedMovement = await tx.treasuryMovement.findFirst({
          where: { shopId, idempotencyKey: 'refund-completion:' + refund.id },
        });
        if (!completedMovement ||
            completedMovement.status !== TreasuryMovementStatus.POSTED ||
            completedMovement.movementType !== TreasuryMovementType.PAY ||
            completedMovement.fromFinancialAccountId !== refund.payment.financialAccountId ||
            completedMovement.toFinancialAccountId !== null ||
            !new Prisma.Decimal(completedMovement.amount).equals(refund.amount) ||
            completedMovement.currencyCode !== refund.currencyCode ||
            completedMovement.amountUnit !== refund.amountUnit ||
            completedMovement.referenceType !== 'REFUND' ||
            completedMovement.referenceId !== refund.id) {
          throw new PaymentDomainError(
            'Completed refund is missing its matching posted treasury movement.',
            'INVALID_PAYMENT_STATE',
          );
        }
        return refund;
      }
      if (refund.status !== RefundStatus.REQUESTED && refund.status !== RefundStatus.PENDING) {
        throw new PaymentDomainError('Only requested or pending refunds can be completed.', 'INVALID_PAYMENT_STATE');
      }

      const payment = refund.payment;
      if (!payment.financialAccountId) {
        throw new PaymentDomainError('The source payment has no financial account for the refund.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
      }
      if (
        payment.currencyCode !== refund.currencyCode ||
        payment.amountUnit !== refund.amountUnit ||
        (refund.currencyCode === 'IRR' && (!refund.amountUnit || !payment.amountUnit))
      ) {
        throw new PaymentDomainError(
          'Refund currency or amount unit is unknown or does not match its source payment.',
          'INVALID_REFUND_ALLOCATION',
        );
      }
      if (payment.status !== PaymentRecordStatus.CAPTURED &&
          payment.status !== PaymentRecordStatus.PARTIALLY_REFUNDED) {
        throw new PaymentDomainError('The source payment is not in a refundable captured state.', 'INVALID_PAYMENT_STATE');
      }

      // Do not calculate a payment's cumulative refunded amount by silently
      // excluding historical completed refunds whose denomination is unknown
      // or inconsistent with the source payment.
      const ambiguousCompletedRefund = await tx.refund.findFirst({
        where: {
          shopId,
          paymentId: payment.id,
          status: RefundStatus.COMPLETED,
          OR: [
            { currencyCode: { not: payment.currencyCode } },
            ...(payment.currencyCode === 'IRR'
              ? [{ amountUnit: null }, { amountUnit: { not: payment.amountUnit! } }]
              : []),
          ],
        },
        select: { id: true },
      });
      if (ambiguousCompletedRefund) {
        throw new PaymentDomainError(
          'A completed historical refund has an unknown or inconsistent currency unit; audit it before completing another refund.',
          'INVALID_REFUND_ALLOCATION',
        );
      }

      const account = await tx.financialAccount.findFirst({
        where: {
          id: payment.financialAccountId,
          shopId,
          currencyCode: refund.currencyCode,
        },
      });
      if (!account) {
        throw new PaymentDomainError('The source financial account was not found for this shop and currency.', 'FINANCIAL_ACCOUNT_NOT_FOUND');
      }

      if (payment.allocations.length > 0) {
        if (refund.allocations.length === 0) {
          throw new PaymentDomainError('A refund linked to orders must contain order allocation details.', 'REFUND_ALLOCATION_REQUIRED');
        }
        const allocationTotal = refund.allocations.reduce((sum, item) => {
          if (!payment.allocations.some(source => source.id === item.paymentAllocationId)) {
            throw new PaymentDomainError('Refund allocation does not belong to the source payment.', 'INVALID_REFUND_ALLOCATION');
          }
          if (item.amountUnit !== item.paymentAllocation.amountUnit ||
              item.amountUnit !== payment.amountUnit) {
            throw new PaymentDomainError('Refund allocation unit does not match the source payment allocation.', 'INVALID_REFUND_ALLOCATION');
          }
          return sum.plus(item.amount);
        }, new Prisma.Decimal(0));
        if (!allocationTotal.equals(refund.amount)) {
          throw new PaymentDomainError('Refund allocations must equal the refund amount before completion.', 'INVALID_REFUND_ALLOCATION');
        }
      } else if (refund.allocations.length > 0) {
        throw new PaymentDomainError('Refund allocations exist without source payment allocations.', 'INVALID_REFUND_ALLOCATION');
      }

      const transitioned = await tx.refund.updateMany({
        where: { id: refund.id, shopId, status: { in: [RefundStatus.REQUESTED, RefundStatus.PENDING] } },
        data: { status: RefundStatus.COMPLETED, completedAt: new Date() },
      });
      if (transitioned.count !== 1) {
        // Do not treat a concurrent completion as successful here: this
        // transaction has not verified the corresponding treasury movement.
        // The caller can retry; the completed-state branch validates it.
        throw new PaymentDomainError('Refund state changed before completion; retry to verify its treasury movement.', 'INVALID_PAYMENT_STATE');
      }

      const movementKey = 'refund-completion:' + refund.id;
      const existingMovement = await tx.treasuryMovement.findFirst({
        where: { shopId, idempotencyKey: movementKey },
      });
      if (existingMovement) {
        if (existingMovement.status !== TreasuryMovementStatus.POSTED ||
            existingMovement.movementType !== TreasuryMovementType.PAY ||
            existingMovement.fromFinancialAccountId !== account.id ||
            existingMovement.toFinancialAccountId !== null ||
            !new Prisma.Decimal(existingMovement.amount).equals(refund.amount) ||
            existingMovement.currencyCode !== refund.currencyCode ||
            existingMovement.amountUnit !== refund.amountUnit ||
            existingMovement.referenceType !== 'REFUND' ||
            existingMovement.referenceId !== refund.id) {
          throw new PaymentDomainError('An incompatible treasury movement already uses this refund key.', 'INVALID_PAYMENT_STATE');
        }
      } else {
        await tx.treasuryMovement.create({
          data: {
            shopId,
            movementType: TreasuryMovementType.PAY,
            fromFinancialAccountId: account.id,
            amount: refund.amount,
            amountUnit: refund.amountUnit,
            currencyCode: refund.currencyCode,
            referenceType: 'REFUND',
            referenceId: refund.id,
            idempotencyKey: movementKey,
            status: TreasuryMovementStatus.POSTED,
            reason: 'Completed refund: ' + refund.reason,
            createdBy: actorId,
            occurredAt: new Date(),
            postedAt: new Date(),
          },
        });
      }

      const completedRefunds = await tx.refund.aggregate({
        where: {
          shopId,
          paymentId: payment.id,
          status: RefundStatus.COMPLETED,
          currencyCode: payment.currencyCode,
          amountUnit: payment.amountUnit,
        },
        _sum: { amount: true },
      });
      const refundedAmount = completedRefunds._sum.amount ?? new Prisma.Decimal(0);
      await tx.payment.updateMany({
        where: {
          id: payment.id,
          shopId,
          status: { in: [PaymentRecordStatus.CAPTURED, PaymentRecordStatus.PARTIALLY_REFUNDED] },
        },
        data: {
          status: refundedAmount.greaterThanOrEqualTo(payment.amount)
            ? PaymentRecordStatus.REFUNDED
            : PaymentRecordStatus.PARTIALLY_REFUNDED,
        },
      });

      const affectedOrderIds = [...new Set(refund.allocations.map(item => item.paymentAllocation.orderId))];
      for (const orderId of affectedOrderIds) {
        const order = await tx.order.findFirst({
          where: { id: orderId, shopId },
          select: { id: true, total: true, currencyCode: true, amountUnit: true },
        });
        if (!order || order.currencyCode !== payment.currencyCode || order.amountUnit !== payment.amountUnit) {
          throw new PaymentDomainError('An affected order has a different or unknown currency unit.', 'INVALID_REFUND_ALLOCATION');
        }

        const ambiguousOrderPaymentAllocation = await tx.paymentAllocation.findFirst({
          where: {
            shopId,
            orderId,
            payment: {
              is: {
                status: {
                  in: [
                    PaymentRecordStatus.CAPTURED,
                    PaymentRecordStatus.PARTIALLY_REFUNDED,
                    PaymentRecordStatus.REFUNDED,
                  ],
                },
                OR: [
                  { currencyCode: { not: order.currencyCode } },
                  ...(order.amountUnit !== null
                    ? [{ amountUnit: null }, { amountUnit: { not: order.amountUnit } }]
                    : [{ amountUnit: { not: null } }]),
                ],
              },
            },
            OR: [
              ...(order.amountUnit !== null
                ? [{ amountUnit: null }]
                : []),
              { amountUnit: { not: order.amountUnit } },
            ],
          },
          select: { id: true },
        });
        if (ambiguousOrderPaymentAllocation) {
          throw new PaymentDomainError(
            'Captured order allocations contain an unknown or inconsistent currency unit; audit them before recalculating the order balance.',
            'INVALID_REFUND_ALLOCATION',
          );
        }

        const capturedAllocations = await tx.paymentAllocation.aggregate({
          where: {
            shopId,
            orderId,
            amountUnit: order.amountUnit,
            payment: {
              is: {
                currencyCode: order.currencyCode,
                amountUnit: order.amountUnit,
                status: {
                  in: [
                    PaymentRecordStatus.CAPTURED,
                    PaymentRecordStatus.PARTIALLY_REFUNDED,
                    PaymentRecordStatus.REFUNDED,
                  ],
                },
              },
            },
          },
          _sum: { allocatedAmount: true },
        });
        // A refund allocation with a different currency or an unknown
        // denomination cannot be silently omitted from the order balance.
        const ambiguousOrderRefund = await tx.refundAllocation.findFirst({
          where: {
            shopId,
            paymentAllocation: { is: { orderId } },
            OR: [
              ...(order.amountUnit !== null
                ? [{ amountUnit: null }]
                : []),
              { amountUnit: { not: order.amountUnit } },
              { refund: { is: { currencyCode: { not: order.currencyCode } } } },
              ...(order.amountUnit !== null
                ? [
                    { refund: { is: { amountUnit: null } } },
                    { refund: { is: { amountUnit: { not: order.amountUnit } } } },
                  ]
                : [{ refund: { is: { amountUnit: { not: null } } } }]),
            ],
            refund: { is: { status: RefundStatus.COMPLETED } },
          },
          select: { id: true },
        });
        if (ambiguousOrderRefund) {
          throw new PaymentDomainError(
            'Completed order refunds contain an unknown or inconsistent currency unit; audit them before recalculating the order balance.',
            'INVALID_REFUND_ALLOCATION',
          );
        }

        const completedOrderRefunds = await tx.refundAllocation.aggregate({
          where: {
            shopId,
            amountUnit: order.amountUnit,
            paymentAllocation: { is: { orderId } },
            refund: {
              is: {
                status: RefundStatus.COMPLETED,
                currencyCode: order.currencyCode,
                amountUnit: order.amountUnit,
              },
            },
          },
          _sum: { amount: true },
        });
        const grossPaid = capturedAllocations._sum.allocatedAmount ?? new Prisma.Decimal(0);
        const netPaid = Prisma.Decimal.max(
          grossPaid.minus(completedOrderRefunds._sum.amount ?? new Prisma.Decimal(0)),
          new Prisma.Decimal(0),
        );
        await tx.order.update({
          where: { id: orderId },
          data: {
            paymentStatus: grossPaid.greaterThanOrEqualTo(order.total) && netPaid.isZero()
              ? OrderPaymentStatus.REFUNDED
              : netPaid.isZero()
                ? OrderPaymentStatus.UNPAID
                : netPaid.greaterThanOrEqualTo(order.total)
                  ? OrderPaymentStatus.PAID
                  : OrderPaymentStatus.PARTIALLY_PAID,
          },
        });
      }

      return tx.refund.findFirstOrThrow({
        where: { id: refund.id, shopId },
        include: { allocations: true },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async getById(shopId: string, paymentId: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, shopId },
      include: { allocations: true, attempts: true, refunds: true, settlementLines: true },
    });
    if (!payment) {
      throw new PaymentDomainError('Payment was not found.', 'PAYMENT_NOT_FOUND');
    }
    return payment;
  }
}
