import { Order, OrderStatus, OrderItem } from '../domain/types';
import { InvalidStateTransitionError, OrderNotFoundError, ForbiddenError, InvalidDiscountError } from '../domain/errors';
import { orderRepository } from '../infrastructure/prisma';
import { Prisma } from '@prisma/client';
import { toDomainOrder } from '../domain/mappers';
import { assertSaleLineSnapshotsReconcile } from '../domain/sale-line-snapshot';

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
            eventVersion: 2,
            shopId,
            orderId,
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
    // دفاع لایه‌ی سرویس: اعتبار مبلغ باید مستقل از Zod روتر تضمین شود
    if (amount <= 0) {
      throw new InvalidDiscountError(`Discount amount must be positive, got ${amount}.`);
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

      if (amount > order.total.toNumber()) {
        throw new InvalidStateTransitionError('DISCOUNT', 'Discount amount cannot exceed order total.');
      }

      const newSubtotal = order.subtotal.toNumber() - amount;
      const newTax = Math.round((newSubtotal * this.TAX_RATE) * 100) / 100;
      const newTotal = newSubtotal + newTax;

      const updatedOrder = await tx.order.update({
        where: { id: orderId, shopId },
        data: { 
          subtotal: newSubtotal,
          tax: newTax,
          total: newTotal
        },
        include: { items: true },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'ORDER',
          entityId: orderId,
          userId: cashierId,
          reason: `Manual discount override applied: ${amount}`,
          severity: 'WARNING',
        }
      });

      return toDomainOrder(updatedOrder);
    });
  }
}

export const orderService = new OrderService();
