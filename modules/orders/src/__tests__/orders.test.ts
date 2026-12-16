// @ts-nocheck
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { shiftService } from '../services/ShiftService';
import { reservationService } from '../services/ReservationService';
import { orderService } from '../services/OrderService';
import { ForbiddenError, ReservationConflictError, InvalidStateTransitionError, InvalidDiscountError, ShiftClosedError } from '../domain/errors';
import { OrderStatus } from '../domain/types';
import { prisma } from '../infrastructure/prisma';

vi.mock('../infrastructure/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
    shift: { findFirst: vi.fn(), aggregate: vi.fn(), update: vi.fn(), create: vi.fn() },
    order: { findUniqueOrThrow: vi.fn(), findFirstOrThrow: vi.fn(), aggregate: vi.fn(), update: vi.fn() },
    paymentAllocation: { aggregate: vi.fn() },
    refund: { aggregate: vi.fn() },
    reservation: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
    auditLog: { create: vi.fn() },
    domainEvent: { create: vi.fn() },
  },
  orderRepository: {
    executeAtomicTransaction: vi.fn((cb: any) => cb(prisma)),
  },
}));

describe('Orders Module Security & Logic', () => {
  beforeEach(() => vi.clearAllMocks());

  it('should prevent IDOR: unauthorized cashier closing shift', async () => {
    vi.mocked(prisma.shift.findFirst).mockResolvedValueOnce({
      id: '1', shopId: 'SHOP_A', cashierId: 'CASHIER_A', status: 'OPEN'
    } as any);
    await expect(shiftService.closeShift('SHOP_A', '1', 'CASHIER_B', 100, 'RIAL')).rejects.toThrow(ForbiddenError);
  });

  it('should not find or close a shift belonging to another tenant', async () => {
    vi.mocked(prisma.shift.findFirst).mockResolvedValueOnce(null);
    await expect(shiftService.closeShift('SHOP_A', 'SHIFT_B', 'CASHIER_A', 100, 'RIAL')).rejects.toThrow(ShiftClosedError);

    expect(prisma.shift.findFirst).toHaveBeenCalledWith({
      where: { id: 'SHIFT_B', shopId: 'SHOP_A' },
    });
    expect(prisma.order.aggregate).not.toHaveBeenCalled();
    expect(prisma.paymentAllocation.aggregate).not.toHaveBeenCalled();
    expect(prisma.refund.aggregate).not.toHaveBeenCalled();
    expect(prisma.shift.update).not.toHaveBeenCalled();
  });

  it('should fail closed before reconciliation while payment/refund units are not enforced', async () => {
    const decimal = (value: number) => ({ toNumber: () => value });
    vi.mocked(prisma.shift.findFirst).mockResolvedValueOnce({
      id: 'SHIFT_A', shopId: 'SHOP_A', cashierId: 'CASHIER_A', status: 'OPEN',
      amountUnit: 'TOMAN', openingFloat: decimal(1000), closingFloat: null,
      openedAt: new Date(), closedAt: null,
    } as any);

    await expect(
      shiftService.closeShift('SHOP_A', 'SHIFT_A', 'CASHIER_A', 1200, 'TOMAN'),
    ).rejects.toThrow(/temporarily disabled/i);
    expect(prisma.paymentAllocation.aggregate).not.toHaveBeenCalled();
    expect(prisma.refund.aggregate).not.toHaveBeenCalled();
    expect(prisma.shift.update).not.toHaveBeenCalled();
  });

  it('should reject closing a shift with a different amount unit', async () => {
    vi.mocked(prisma.shift.findFirst).mockResolvedValueOnce({
      id: 'SHIFT_A', shopId: 'SHOP_A', cashierId: 'CASHIER_A', status: 'OPEN', amountUnit: 'TOMAN',
    } as any);
    await expect(
      shiftService.closeShift('SHOP_A', 'SHIFT_A', 'CASHIER_A', 1200, 'RIAL'),
    ).rejects.toThrow(/must match/i);
    expect(prisma.shift.update).not.toHaveBeenCalled();
  });

  it('should reject closing legacy shifts with an unknown unit', async () => {
    vi.mocked(prisma.shift.findFirst).mockResolvedValueOnce({
      id: 'SHIFT_A', shopId: 'SHOP_A', cashierId: 'CASHIER_A', status: 'OPEN', amountUnit: null,
    } as any);
    await expect(
      shiftService.closeShift('SHOP_A', 'SHIFT_A', 'CASHIER_A', 1200, 'RIAL'),
    ).rejects.toThrow(/legacy shift/i);
    expect(prisma.shift.update).not.toHaveBeenCalled();
  });

  it('should persist opening float in canonical Rial and retain the input unit', async () => {
    vi.mocked(prisma.shift.findFirst).mockResolvedValueOnce(null);
    vi.mocked(prisma.shift.create).mockResolvedValueOnce({
      id: 'SHIFT_A', shopId: 'SHOP_A', cashierId: 'CASHIER_A', status: 'OPEN',
      amountUnit: 'TOMAN', openingFloat: { toNumber: () => 250000 },
      openedAt: new Date(), closedAt: null,
    } as any);
    await shiftService.openShift('SHOP_A', 'CASHIER_A', 25000, 'TOMAN');
    expect(prisma.shift.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amountUnit: 'TOMAN', openingFloat: 250000 }),
    });
  });

  it('should reject a negative opening float before opening a shift', async () => {
    await expect(
      shiftService.openShift('SHOP_A', 'CASHIER_A', -1, 'RIAL'),
    ).rejects.toMatchObject({ code: 'INVALID_SHIFT_AMOUNT' });

    expect(prisma.shift.findFirst).not.toHaveBeenCalled();
    expect(prisma.shift.create).not.toHaveBeenCalled();
  });

  it('should reject a toman opening float that overflows canonical Rial', async () => {
    await expect(
      shiftService.openShift('SHOP_A', 'CASHIER_A', Number.MAX_SAFE_INTEGER, 'TOMAN'),
    ).rejects.toMatchObject({ code: 'INVALID_SHIFT_AMOUNT' });

    expect(prisma.shift.findFirst).not.toHaveBeenCalled();
    expect(prisma.shift.create).not.toHaveBeenCalled();
  });

  it('should prevent concurrent reservations on the same table', async () => {
    vi.mocked(prisma.reservation.findFirst).mockResolvedValueOnce({ id: 'R1', tableId: 'T1' } as any);
    await expect(reservationService.createReservation({
      tableId: 'T1', customerId: 'C1', startTime: new Date(), durationHours: 2
    })).rejects.toThrow(ReservationConflictError);
  });

  it('should prevent negative manual discount via Service validation', async () => {
    await expect(orderService.applyDiscount('SHOP_1', 'O1', 'CASHIER_A', -50)).rejects.toThrow(InvalidDiscountError);
  });

  it('should enforce state machine: cannot cancel completed order', () => {
    expect(() => orderService.validateStateTransition(OrderStatus.COMPLETED, OrderStatus.CANCELLED)).toThrow(InvalidStateTransitionError);
  }); 
  it('writes a versioned immutable sale snapshot to the outbox when an order is finalized', async () => {
    const decimal = (value: string) => ({ toNumber: () => Number(value), toString: () => value });
    const order = {
      id: 'ORDER_1',
      shopId: 'SHOP_1',
      branchId: 'BRANCH_1',
      status: 'READY',
      currencyCode: 'IRR',
      amountUnit: 'TOMAN',
      subtotal: decimal('90000'),
      tax: decimal('8100'),
      total: decimal('98100'),
      shift: { cashierId: 'CASHIER_1' },
      items: [{
        id: 'ITEM_1',
        productId: 'PRODUCT_1',
        menuItemId: 'MENU_1',
        productVariantId: 'VARIANT_1',
        quantity: 2,
        unitPrice: decimal('50000'),
        discount: decimal('10000'),
        taxCode: 'VAT9',
        taxRate: decimal('0.09'),
        subtotalAmount: decimal('90000'),
        taxAmount: decimal('8100'),
        totalAmount: decimal('98100'),
      }],
    };
    vi.mocked(prisma.order.findFirstOrThrow).mockResolvedValueOnce(order as any);
    vi.mocked(prisma.order.update).mockResolvedValueOnce({
      ...order,
      status: 'COMPLETED',
      items: order.items,
    } as any);
    vi.mocked(prisma.domainEvent.create).mockResolvedValueOnce({ id: 'EVENT_1' } as any);

    await orderService.finalizeOrder('SHOP_1', 'ORDER_1', 'CASHIER_1');

    expect(prisma.domainEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventName: 'ORDER_FINALIZED',
        payload: expect.objectContaining({
          eventVersion: 3,
          shopId: 'SHOP_1',
          orderId: 'ORDER_1',
          branchId: 'BRANCH_1',
          status: 'COMPLETED',
          currencyCode: 'IRR',
          amountUnit: 'TOMAN',
          subtotal: '90000',
          tax: '8100',
          total: '98100',
          items: [{
            id: 'ITEM_1',
            productId: 'PRODUCT_1',
            menuItemId: 'MENU_1',
            productVariantId: 'VARIANT_1',
            quantity: 2,
            unitPrice: '50000',
            discountAmount: '10000',
            taxCode: 'VAT9',
            taxRate: '0.09',
            subtotalAmount: '90000',
            taxAmount: '8100',
            totalAmount: '98100',
          }],
        }),
        timestamp: expect.any(Date),
      }),
    });
  });

});