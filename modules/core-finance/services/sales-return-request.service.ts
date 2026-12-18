import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { DomainError } from '../domain/errors';
import { calculateSalesReturnLineSnapshot } from './sales-return-line-snapshot';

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

  async approve(shopId: string, salesReturnId: string, userId: string) {
    if (!shopId || !salesReturnId.trim() || !userId) {
      throw new DomainError('Shop, return document and actor are required.', 'INVALID_SALES_RETURN_APPROVAL');
    }

    const execute = () => this.prisma.$transaction(async (tx) => {
      const current = await tx.salesReturn.findFirst({
        where: { id: salesReturnId, shopId },
        include: { lines: true },
      });
      if (!current) {
        throw new DomainError('The return request was not found in this shop.', 'SALES_RETURN_NOT_FOUND');
      }
      if (current.status === 'APPROVED') return current;
      if (current.status !== 'REQUESTED') {
        throw new DomainError('Only requested returns can be approved.', 'SALES_RETURN_INVALID_TRANSITION');
      }

      // Snapshot every approved line from the immutable source sale evidence.
      // Requested quantities have already been reserved; only approved/received
      // returns participate in cumulative monetary allocation.
      const orderItems = await tx.orderItem.findMany({
        where: {
          orderId: current.orderId,
          id: { in: current.lines.map((line) => line.orderItemId) },
          order: { is: { shopId } },
        },
        select: {
          id: true,
          quantity: true,
          unitPrice: true,
          discount: true,
          taxCode: true,
          taxRate: true,
          subtotalAmount: true,
          taxAmount: true,
          totalAmount: true,
        },
      });
      const sourceById = new Map(orderItems.map((item) => [item.id, item]));
      if (sourceById.size !== current.lines.length) {
        throw new DomainError('Original sale lines could not be verified for this return.', 'SALES_RETURN_SOURCE_LINE_MISSING');
      }

      const priorLines = await tx.salesReturnLine.findMany({
        where: {
          shopId,
          orderId: current.orderId,
          orderItemId: { in: current.lines.map((line) => line.orderItemId) },
          salesReturn: {
            shopId,
            orderId: current.orderId,
            status: { in: ['APPROVED', 'RECEIVED'] },
            id: { not: salesReturnId },
          },
        },
        select: {
          orderItemId: true,
          quantity: true,
          discountAmount: true,
          subtotalAmount: true,
          taxAmount: true,
          totalAmount: true,
        },
      });
      const priorByItem = new Map<string, typeof priorLines>();
      for (const prior of priorLines) {
        const bucket = priorByItem.get(prior.orderItemId) ?? [];
        bucket.push(prior);
        priorByItem.set(prior.orderItemId, bucket);
      }

      const snapshots = current.lines.map((line) => {
        const original = sourceById.get(line.orderItemId)!;
        if (original.subtotalAmount === null || original.taxCode === null ||
            original.taxRate === null || original.taxAmount === null ||
            original.totalAmount === null) {
          throw new DomainError(
            'Original sale line is missing verified price, discount, or tax evidence.',
            'SALES_RETURN_SOURCE_SNAPSHOT_INCOMPLETE',
          );
        }
        try {
          const snapshot = calculateSalesReturnLineSnapshot({
            original: {
              quantity: original.quantity,
              unitPrice: original.unitPrice.toNumber(),
              discountAmount: original.discount.toNumber(),
              subtotalAmount: original.subtotalAmount.toNumber(),
              taxCode: original.taxCode,
              taxRate: original.taxRate.toString(),
              taxAmount: original.taxAmount.toNumber(),
              totalAmount: original.totalAmount.toNumber(),
            },
            returnQuantity: line.quantity,
            priorReturns: (priorByItem.get(line.orderItemId) ?? []).map((prior) => ({
              quantity: prior.quantity,
              discountAmount: prior.discountAmount?.toNumber() ?? null,
              subtotalAmount: prior.subtotalAmount?.toNumber() ?? null,
              taxAmount: prior.taxAmount?.toNumber() ?? null,
              totalAmount: prior.totalAmount?.toNumber() ?? null,
            })),
          });
          return { orderItemId: line.orderItemId, ...snapshot };
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Original sale evidence is invalid.';
          throw new DomainError(message, 'SALES_RETURN_SOURCE_SNAPSHOT_INVALID');
        }
      });

      let returnTotal = 0;
      for (const snapshot of snapshots) {
        returnTotal += snapshot.totalAmount;
        if (!Number.isSafeInteger(returnTotal)) {
          throw new DomainError('Return total exceeds the supported integer amount range.', 'SALES_RETURN_AMOUNT_OVERFLOW');
        }
        const updatedLine = await tx.salesReturnLine.updateMany({
          where: { shopId, salesReturnId, orderItemId: snapshot.orderItemId },
          data: {
            unitPrice: snapshot.unitPrice,
            discountAmount: snapshot.discountAmount,
            subtotalAmount: snapshot.subtotalAmount,
            taxCode: snapshot.taxCode,
            taxRate: snapshot.taxRate,
            taxAmount: snapshot.taxAmount,
            totalAmount: snapshot.totalAmount,
          },
        });
        if (updatedLine.count !== 1) {
          throw new DomainError('A return line changed while its financial snapshot was being saved.', 'SALES_RETURN_LINE_SNAPSHOT_CONFLICT');
        }
      }

      const changed = await tx.salesReturn.updateMany({
        where: { id: salesReturnId, shopId, status: 'REQUESTED' },
        data: { status: 'APPROVED', acceptedAt: new Date(), totalAmount: returnTotal },
      });
      if (changed.count !== 1) {
        throw new DomainError('The return request changed concurrently; reload and retry.', 'SALES_RETURN_CONCURRENCY_CONFLICT');
      }

      const approved = await tx.salesReturn.findFirst({
        where: { id: salesReturnId, shopId },
        include: { lines: true },
      });
      if (!approved) {
        throw new DomainError('The approved return could not be reloaded.', 'SALES_RETURN_NOT_FOUND');
      }
      await tx.domainEvent.create({
        data: {
          eventName: 'ORDER_RETURN_APPROVED',
          payload: {
            eventVersion: 1,
            shopId,
            salesReturnId,
            orderId: approved.orderId,
            approvedBy: userId,
            currencyCode: approved.currencyCode,
            amountUnit: approved.amountUnit,
            // These values are copied from verified original-sale evidence;
            // this event still does not trigger a refund or inventory movement.
            totalAmount: approved.totalAmount?.toString() ?? null,
            lines: approved.lines.map((line) => ({
              orderItemId: line.orderItemId,
              quantity: line.quantity,
              unitPrice: line.unitPrice?.toString() ?? null,
              discountAmount: line.discountAmount?.toString() ?? null,
              subtotalAmount: line.subtotalAmount?.toString() ?? null,
              taxCode: line.taxCode,
              taxRate: line.taxRate?.toString() ?? null,
              taxAmount: line.taxAmount?.toString() ?? null,
              totalAmount: line.totalAmount?.toString() ?? null,
            })),
          },
          timestamp: new Date(),
        },
      });
      return approved;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      try {
        return await execute();
      } catch (error) {
        if (isPrismaCode(error, 'P2034') && attempt < MAX_TRANSACTION_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 15));
          continue;
        }
        throw error;
      }
    }
    throw new DomainError('The return approval could not be serialized; retry the operation.', 'SALES_RETURN_CONCURRENCY_RETRY');
  }

  async receive(
    shopId: string,
    salesReturnId: string,
    userId: string,
    inputLines: Array<{ orderItemId: string; disposition: 'RESTOCK' | 'DAMAGED' | 'DISPOSAL' | 'NO_STOCK' }>,
  ) {
    if (!shopId || !salesReturnId.trim() || !userId || !Array.isArray(inputLines) ||
        inputLines.length === 0 || inputLines.length > 100) {
      throw new DomainError('Shop, return, actor and receipt lines are required.', 'INVALID_SALES_RETURN_RECEIPT');
    }
    const allowed = new Set(['RESTOCK', 'DAMAGED', 'DISPOSAL', 'NO_STOCK']);
    const lines = inputLines.map((line) => {
      if (!line || typeof line.orderItemId !== 'string' || !line.orderItemId.trim() ||
          !allowed.has(line.disposition)) {
        throw new DomainError('Each received item requires a valid physical disposition.', 'INVALID_SALES_RETURN_RECEIPT');
      }
      return { orderItemId: line.orderItemId.trim(), disposition: line.disposition };
    }).sort((a, b) => a.orderItemId.localeCompare(b.orderItemId));
    if (new Set(lines.map((line) => line.orderItemId)).size !== lines.length) {
      throw new DomainError('Each return item must have exactly one receipt disposition.', 'INVALID_SALES_RETURN_RECEIPT');
    }
    const receiptDetails = { version: 1, lines };

    const execute = () => this.prisma.$transaction(async (tx) => {
      const current = await tx.salesReturn.findFirst({
        where: { id: salesReturnId, shopId },
        include: { lines: true },
      });
      if (!current) throw new DomainError('The return request was not found in this shop.', 'SALES_RETURN_NOT_FOUND');
      if (current.status === 'RECEIVED') {
        if (JSON.stringify(current.receiptDetails) !== JSON.stringify(receiptDetails)) {
          throw new DomainError('This return was already received with different dispositions.', 'SALES_RETURN_RECEIPT_CONFLICT');
        }
        return current;
      }
      if (current.status !== 'APPROVED') {
        throw new DomainError('Only approved returns can be physically received.', 'SALES_RETURN_INVALID_TRANSITION');
      }
      const expectedIds = current.lines.map((line) => line.orderItemId).sort();
      if (expectedIds.length !== lines.length || expectedIds.some((id, index) => id !== lines[index]?.orderItemId)) {
        throw new DomainError('A disposition is required for every approved return line and no other item.', 'INVALID_SALES_RETURN_RECEIPT');
      }

      const now = new Date();
      const changed = await tx.salesReturn.updateMany({
        where: { id: salesReturnId, shopId, status: 'APPROVED' },
        data: { status: 'RECEIVED', receivedAt: now, receivedBy: userId, receiptDetails },
      });
      if (changed.count !== 1) {
        throw new DomainError('The return changed concurrently; reload and retry.', 'SALES_RETURN_CONCURRENCY_CONFLICT');
      }
      const received = await tx.salesReturn.findFirst({
        where: { id: salesReturnId, shopId },
        include: { lines: true },
      });
      if (!received) throw new DomainError('The received return could not be reloaded.', 'SALES_RETURN_NOT_FOUND');

      await tx.domainEvent.create({
        data: {
          eventName: 'ORDER_RETURN_RECEIVED',
          payload: {
            eventVersion: 1,
            shopId,
            salesReturnId,
            orderId: received.orderId,
            receivedBy: userId,
            receivedAt: now.toISOString(),
            currencyCode: received.currencyCode,
            amountUnit: received.amountUnit,
            // Disposition is an auditable physical-receipt decision only.
            // It does not create stock movements, refunds, or accounting vouchers.
            lines: received.lines.map((line) => ({
              orderItemId: line.orderItemId,
              quantity: line.quantity,
              disposition: lines.find((entry) => entry.orderItemId === line.orderItemId)!.disposition,
            })),
          },
          timestamp: now,
        },
      });
      return received;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      try {
        return await execute();
      } catch (error) {
        if (isPrismaCode(error, 'P2034') && attempt < MAX_TRANSACTION_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 15));
          continue;
        }
        throw error;
      }
    }
    throw new DomainError('The return receipt could not be serialized; retry the operation.', 'SALES_RETURN_CONCURRENCY_RETRY');
  }


}
