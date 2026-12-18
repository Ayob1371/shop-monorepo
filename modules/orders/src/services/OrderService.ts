import { Order, OrderStatus, OrderItem } from '../domain/types';
import { InvalidStateTransitionError, OrderNotFoundError, ForbiddenError, InvalidDiscountError } from '../domain/errors';
import { orderRepository } from '../infrastructure/prisma';
import { Prisma } from '@prisma/client';
import { toDomainOrder } from '../domain/mappers';
import { assertSaleLineSnapshotsReconcile, applyOrderDiscountToSaleLineSnapshots } from '../domain/sale-line-snapshot';

export class OrderService {
  private readonly TAX_RATE = 0.09;

  public calculateCartTotals(items: OrderItem[]): { subtotal: number; tax: number; total: number } {
    const subtotal = items.reduce((sum, item) => {
      return sum + (item.quantity * item.unitPrice) - item.discount;
    }, 0);

    const tax = subtotal * this.TAX_RATE;
    const total = subtotal + tax;

    return {
      subtotal: Math.round(subtotal * 100) / 100,
      tax: Math.round(tax * 100) / 100,
      total: Math.round(total * 100) / 100,
    };
  }

  public validateStateTransition(current: OrderStatus, next: OrderStatus): void {
    const transitions: Record<OrderStatus, OrderStatus[]> = {
      [OrderStatus.DRAFT]: [OrderStatus.HELD, OrderStatus.PENDING],
      [OrderStatus.HELD]: [OrderStatus.PENDING, OrderStatus.CANCELLED],
      [OrderStatus.PENDING]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
      [OrderStatus.PREPARING]: [OrderStatus.READY, OrderStatus.CANCELLED],
      [OrderStatus.READY]: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
      [OrderStatus.COMPLETED]: [],
      [OrderStatus.CANCELLED]: [],
    };

    if (!transitions[current].includes(next)) {
      throw new InvalidStateTransitionError(current, next);
    }
  }

  public async finalizeOrder(shopId: string, orderId: string, requestingUserId: string): Promise<Order> {
    return orderRepository.executeAtomicTransaction(async (tx) => {
      let order;
      try {
        order = await tx.order.findFirstOrThrow({
          where: { id: orderId, shopId },
          include: { items: true, shift: true },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
          throw new OrderNotFoundError(orderId);
        }
        throw error;
      }

      if (order.shift?.cashierId !== requestingUserId) {
        throw new ForbiddenError('You are not authorized to finalize this order.');
      }

      this.validateStateTransition(order.status as OrderStatus, OrderStatus.COMPLETED);

      // A manual order-level discount or a legacy writer may have changed the
      // header after line evidence was captured. Never emit an accounting event
      // unless complete line snapshots still reconcile to the persisted header.
      try {
        assertSaleLineSnapshotsReconcile(
          {
            subtotal: order.subtotal.toNumber(),
            tax: order.tax.toNumber(),
            total: order.total.toNumber(),
          },
          order.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice.toNumber(),
            discount: item.discount.toNumber(),
            taxCode: item.taxCode,
            taxRate: item.taxRate?.toString() ?? null,
            subtotalAmount: item.subtotalAmount?.toString() ?? null,
            taxAmount: item.taxAmount?.toString() ?? null,
            totalAmount: item.totalAmount?.toString() ?? null,
          })),
        );
      } catch {
        throw new InvalidStateTransitionError(
          'FINALIZE',
          'Sale line snapshots are incomplete or do not reconcile with the order totals.',
        );
      }
      
      const updatedOrder = await tx.order.update({
        where: { id: orderId, shopId },
        data: { status: OrderStatus.COMPLETED },
        include: { items: true },
      });

      const finalizedAt = new Date();
      // Persist an immutable, JSON-safe sale snapshot in the same transaction as
      // the status transition. Accounting consumes this outbox event later; it
      // must not infer historical amounts from mutable order rows or payments.
      await tx.domainEvent.create({
        data: {
          eventName: 'ORDER_FINALIZED',
          payload: {
            eventVersion: 3,
            shopId,
            orderId,
            branchId: order.branchId ?? null,
            status: OrderStatus.COMPLETED,
            currencyCode: order.currencyCode ?? null,
            amountUnit: order.amountUnit ?? null,
            finalizedAt: finalizedAt.toISOString(),
            subtotal: order.subtotal.toString(),
            tax: order.tax.toString(),
            total: order.total.toString(),
            items: order.items.map((item) => ({
              id: item.id,
              productId: item.productId,
              menuItemId: item.menuItemId ?? null,
              productVariantId: item.productVariantId ?? null,
              quantity: item.quantity,
              unitPrice: item.unitPrice.toString(),
              discountAmount: item.discount.toString(),
              taxCode: item.taxCode ?? null,
              taxRate: item.taxRate?.toString() ?? null,
              subtotalAmount: item.subtotalAmount?.toString() ?? null,
              taxAmount: item.taxAmount?.toString() ?? null,
              totalAmount: item.totalAmount?.toString() ?? null,
            })),
          },
          timestamp: finalizedAt,
        },
      });

      return toDomainOrder(updatedOrder);
    });
  }

  public async applyDiscount(shopId: string, orderId: string, cashierId: string, amount: number): Promise<Order> {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new InvalidDiscountError(`Discount amount must be a positive safe integer, got ${amount}.`);
    }
    return orderRepository.executeAtomicTransaction(async (tx) => {
      let order;
      try {
        order = await tx.order.findFirstOrThrow({
          where: { id: orderId, shopId },
          include: { items: true },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
          throw new OrderNotFoundError(orderId);
        }
        throw error;
      }

      const subtotal = order.subtotal.toNumber();
      if (!Number.isSafeInteger(subtotal) || amount > subtotal) {
        throw new InvalidStateTransitionError('DISCOUNT', 'Discount amount cannot exceed order subtotal.');
      }

      const lineEvidence = order.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice.toNumber(),
        discount: item.discount.toNumber(),
        taxCode: item.taxCode,
        taxRate: item.taxRate?.toString() ?? null,
        subtotalAmount: item.subtotalAmount?.toString() ?? null,
        taxAmount: item.taxAmount?.toString() ?? null,
        totalAmount: item.totalAmount?.toString() ?? null,
      }));
      const snapshotCount = lineEvidence.filter((line) =>
        [line.taxCode, line.taxRate, line.subtotalAmount, line.taxAmount, line.totalAmount]
          .some((value) => value !== null && value !== undefined),
      ).length;

      let updateData: any;
      if (snapshotCount > 0) {
        // Snapshot-aware orders must keep item evidence and header totals in sync.
        const currentTax = order.tax.toNumber();
        const currentTotal = order.total.toNumber();
        assertSaleLineSnapshotsReconcile(
          { subtotal, tax: currentTax, total: currentTotal },
          lineEvidence,
        );
        const discounted = applyOrderDiscountToSaleLineSnapshots(lineEvidence, amount);
        updateData = {
          subtotal: discounted.subtotal,
          tax: discounted.tax,
          total: discounted.total,
          items: {
            update: order.items.map((item, index) => ({
              where: { id: item.id },
              data: {
                discount: discounted.lines[index].discount,
                subtotalAmount: discounted.lines[index].subtotalAmount,
                taxAmount: discounted.lines[index].taxAmount,
                totalAmount: discounted.lines[index].totalAmount,
              },
            })),
          },
        };
      } else {
        // Legacy rows have no tax evidence. Preserve the existing legacy tax
        // behavior, but never fabricate item-level tax snapshots.
        const newSubtotal = subtotal - amount;
        const newTax = Math.round((newSubtotal * this.TAX_RATE) * 100) / 100;
        updateData = { subtotal: newSubtotal, tax: newTax, total: newSubtotal + newTax };
      }

      const updatedOrder = await tx.order.update({
        where: { id: orderId, shopId },
        data: updateData,
        include: { items: true },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'ORDER',
          entityId: orderId,
          userId: cashierId,
          reason: `Manual discount allocated across order lines: ${amount}`,
          severity: 'WARNING',
        },
      });

      return toDomainOrder(updatedOrder);
    });
  }}

export const orderService = new OrderService();
