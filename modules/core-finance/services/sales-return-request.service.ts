import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';

export type SalesReturnRequestLineInput = {
  orderItemId: string;
  quantity: number;
};

const RESERVED_RETURN_STATUSES = ['REQUESTED', 'APPROVED', 'RECEIVED'] as const;
const MAX_TRANSACTION_ATTEMPTS = 3;

function isPrismaCode(error: unknown, code: string): boolean {
  return !!error && typeof error === 'object' && 'code' in error &&
    (error as { code?: unknown }).code === code;
}

function normalizeLines(lines: SalesReturnRequestLineInput[]): SalesReturnRequestLineInput[] {
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 100) {
    throw new DomainError('At least one and no more than 100 return lines are required.', 'INVALID_SALES_RETURN_LINES');
  }
  const normalized = lines.map((line) => {
    if (!line || typeof line.orderItemId !== 'string' || !line.orderItemId.trim() ||
        !Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
      throw new DomainError('Each return line requires an item id and a positive safe integer quantity.', 'INVALID_SALES_RETURN_LINES');
    }
    return { orderItemId: line.orderItemId.trim(), quantity: line.quantity };
  }).sort((a, b) => a.orderItemId.localeCompare(b.orderItemId));
  if (new Set(normalized.map((line) => line.orderItemId)).size !== normalized.length) {
    throw new DomainError('An order item may appear only once in a return request.', 'INVALID_SALES_RETURN_LINES');
  }
  return normalized;
}

function hashRequest(orderId: string, lines: SalesReturnRequestLineInput[]): string {
  return createHash('sha256')
    .update(JSON.stringify({ orderId, lines }))
    .digest('hex');
}

export class SalesReturnRequestService {
  constructor(private readonly prisma: PrismaClient) {}

  async request(
    shopId: string,
    orderId: string,
    idempotencyKey: string,
    inputLines: SalesReturnRequestLineInput[],
    userId: string,
  ) {
    const key = idempotencyKey.trim();
    if (!shopId || !orderId.trim() || !userId || key.length < 8 || key.length > 128) {
      throw new DomainError('Shop, order, actor and a valid idempotency key are required.', 'INVALID_SALES_RETURN_REQUEST');
    }
    const lines = normalizeLines(inputLines);
    const requestHash = hashRequest(orderId, lines);

    const execute = () => this.prisma.$transaction(async (tx) => {
      const existing = await tx.salesReturn.findFirst({
        where: { shopId, idempotencyKey: key },
        include: { lines: true },
      });
      if (existing) {
        if (existing.requestHash !== requestHash || existing.orderId !== orderId) {
          throw new DomainError('This idempotency key was already used for a different return request.', 'SALES_RETURN_IDEMPOTENCY_CONFLICT');
        }
        return existing;
      }

      const order = await tx.order.findFirst({
        where: { id: orderId, shopId },
        include: { items: { select: { id: true, quantity: true } } },
      });
      if (!order) throw new DomainError('The source order was not found in this shop.', 'SALES_RETURN_ORDER_NOT_FOUND');
      if (order.status !== 'COMPLETED') {
        throw new DomainError('Only completed orders can have a return request.', 'SALES_RETURN_ORDER_NOT_COMPLETED');
      }
      const verifiedAmountUnit = order.amountUnit;
      if (order.currencyCode !== 'IRR' || !verifiedAmountUnit) {
        throw new DomainError('Return requests require a verified IRR amount unit.', 'SALES_RETURN_UNSUPPORTED_DENOMINATION');
      }

      const sourceItems = new Map(order.items.map((item) => [item.id, item]));
      for (const line of lines) {
        if (!sourceItems.has(line.orderItemId)) {
          throw new DomainError('Every return line must belong to the selected source order.', 'INVALID_SALES_RETURN_LINES');
        }
      }

      const priorLines = await tx.salesReturnLine.findMany({
        where: {
          shopId,
          orderId,
          salesReturn: { shopId, orderId, status: { in: [...RESERVED_RETURN_STATUSES] } },
        },
        select: { orderItemId: true, quantity: true },
      });
      const alreadyReserved = new Map<string, number>();
      for (const prior of priorLines) {
        alreadyReserved.set(prior.orderItemId, (alreadyReserved.get(prior.orderItemId) ?? 0) + prior.quantity);
      }
      for (const line of lines) {
        const original = sourceItems.get(line.orderItemId)!;
        const remaining = original.quantity - (alreadyReserved.get(line.orderItemId) ?? 0);
        if (line.quantity > remaining) {
          throw new DomainError(
            `Return quantity for item ${line.orderItemId} exceeds the remaining sold quantity (${Math.max(remaining, 0)}).`,
            'SALES_RETURN_QUANTITY_EXCEEDED',
          );
        }
      }

      const created = await tx.salesReturn.create({
        data: {
          shopId,
          orderId,
          status: 'REQUESTED',
          currencyCode: order.currencyCode,
          amountUnit: verifiedAmountUnit,
          totalAmount: null,
          idempotencyKey: key,
          requestHash,
          requestedBy: userId,
          lines: {
            create: lines.map((line) => ({
              // Connect through the compound order/item key so Prisma can
              // satisfy the required tenant-scoped OrderItem relation.
              orderItem: {
                connect: {
                  orderId_id: { orderId, id: line.orderItemId },
                },
              },
              quantity: line.quantity,
              unitPrice: null,
              discountAmount: null,
              subtotalAmount: null,
              taxCode: null,
              taxRate: null,
              taxAmount: null,
              totalAmount: null,
              amountUnit: verifiedAmountUnit,
            })),
          },
        },
        include: { lines: true },
      });

      await tx.domainEvent.create({
        data: {
          eventName: 'ORDER_RETURN_REQUESTED',
          payload: {
            eventVersion: 1,
            shopId,
            orderId,
            salesReturnId: created.id,
            currencyCode: order.currencyCode,
            amountUnit: verifiedAmountUnit,
            requestHash,
            lines,
          },
          timestamp: new Date(),
        },
      });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      try {
        return await execute();
      } catch (error) {
        if (isPrismaCode(error, 'P2034') && attempt < MAX_TRANSACTION_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 15));
          continue;
        }
        if (isPrismaCode(error, 'P2002')) {
          const existing = await this.prisma.salesReturn.findFirst({
            where: { shopId, idempotencyKey: key },
            include: { lines: true },
          });
          if (existing) {
            if (existing.requestHash === requestHash && existing.orderId === orderId) return existing;
            throw new DomainError('This idempotency key was already used for a different return request.', 'SALES_RETURN_IDEMPOTENCY_CONFLICT');
          }
        }
        throw error;
      }
    }
    throw new DomainError('The return request could not be serialized; retry the operation.', 'SALES_RETURN_CONCURRENCY_RETRY');
  }
}
