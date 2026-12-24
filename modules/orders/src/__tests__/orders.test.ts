// @ts-nocheck
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { shiftService } from '../services/ShiftService';
import { reservationService } from '../services/ReservationService';
import { orderService } from '../services/OrderService';
import { ForbiddenError, ReservationConflictError, InvalidStateTransitionError, InvalidDiscountError } from '../domain/errors';
import { OrderStatus } from '../domain/types';
import { prisma } from '../infrastructure/prisma';

vi.mock('../infrastructure/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
    shift: { findUnique: vi.fn(), findFirst: vi.fn(), aggregate: vi.fn(), update: vi.fn(), create: vi.fn() },
    order: { findUniqueOrThrow: vi.fn(), findFirstOrThrow: vi.fn(), aggregate: vi.fn(), update: vi.fn() },
    reservation: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
    customer: { findFirst: vi.fn() },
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
    vi.mocked(prisma.shift.findFirst).mockResolvedValueOnce({ id: '1', shopId: 'SHOP_A', cashierId: 'CASHIER_A', status: 'OPEN' } as any);
    await expect(shiftService.closeShift('SHOP_A', '1', 'CASHIER_B', 100)).rejects.toThrow(ForbiddenError);
  });

  it('should not reveal or close a shift belonging to another shop', async () => {
    vi.mocked(prisma.shift.findFirst).mockResolvedValueOnce(null);
    await expect(shiftService.closeShift('SHOP_A', 'SHIFT_SHOP_B', 'CASHIER_A', 100)).rejects.toThrow();
    expect(prisma.shift.findFirst).toHaveBeenCalledWith({
      where: { id: 'SHIFT_SHOP_B', shopId: 'SHOP_A' },
    });
    expect(prisma.order.aggregate).not.toHaveBeenCalled();
    expect(prisma.shift.update).not.toHaveBeenCalled();
  });

  it('should prevent concurrent reservations on the same table', async () => {
    vi.mocked(prisma.customer.findFirst).mockResolvedValueOnce({ id: 'C1' } as any);
    vi.mocked(prisma.reservation.findFirst).mockResolvedValueOnce({ id: 'R1', tableId: 'T1' } as any);
    await expect(reservationService.createReservation({
      tableId: 'T1', customerId: 'C1', startTime: new Date(), durationHours: 2
    }, 'SHOP_A')).rejects.toThrow(ReservationConflictError);
  });

  it('should reject a reservation customer owned by another shop', async () => {
    vi.mocked(prisma.customer.findFirst).mockResolvedValueOnce(null);
    await expect(reservationService.createReservation({
      tableId: 'T1', customerId: 'CUSTOMER_SHOP_B', startTime: new Date(), durationHours: 2
    }, 'SHOP_A')).rejects.toThrow(ForbiddenError);
    expect(prisma.customer.findFirst).toHaveBeenCalledWith({
      where: { id: 'CUSTOMER_SHOP_B', shopId: 'SHOP_A' },
      select: { id: true },
    });
    expect(prisma.reservation.create).not.toHaveBeenCalled();
  });

  it('should prevent another cashier from discounting an order in the same shop', async () => {
    vi.mocked(prisma.order.findFirstOrThrow).mockResolvedValueOnce({
      id: 'ORDER_A',
      shift: { cashierId: 'CASHIER_B' },
    } as any);

    await expect(orderService.applyDiscount('SHOP_A', 'ORDER_A', 'CASHIER_A', 10)).rejects.toThrow(ForbiddenError);
    expect(prisma.order.findFirstOrThrow).toHaveBeenCalledWith({
      where: { id: 'ORDER_A', shopId: 'SHOP_A' },
      include: { items: true, shift: true },
    });
    expect(prisma.order.update).not.toHaveBeenCalled();
  });

  it('should prevent negative manual discount via Service validation', async () => {
    await expect(orderService.applyDiscount('SHOP_1', 'O1', 'CASHIER_A', -50)).rejects.toThrow(InvalidDiscountError);
  });

  it('should enforce state machine: cannot cancel completed order', () => {
    expect(() => orderService.validateStateTransition(OrderStatus.COMPLETED, OrderStatus.CANCELLED)).toThrow(InvalidStateTransitionError);
  });
});
