import { Prisma } from '@prisma/client';
import { Order, OrderItem, Reservation, Shift, OrderStatus, PaymentStatus, ReservationStatus, ShiftStatus } from './types';

type PrismaOrder = Prisma.OrderGetPayload<{ include: { items: true } }>;
type PrismaReservation = Prisma.ReservationGetPayload<{}>;
type PrismaShift = Prisma.ShiftGetPayload<{}>;

export function toDomainOrder(prismaOrder: PrismaOrder): Order {
  return {
    id: prismaOrder.id,
    shiftId: prismaOrder.shiftId ?? '',
    tableId: prismaOrder.tableId ?? undefined,
    items: prismaOrder.items.map((item): OrderItem => ({
      id: item.id,
      productId: item.productId,
      menuItemId: item.menuItemId ?? undefined,
      productVariantId: item.productVariantId ?? undefined,
      quantity: item.quantity,
      unitPrice: item.unitPrice.toNumber(),
      discount: item.discount.toNumber(),
      notes: item.notes ?? undefined,
    })),
    subtotal: prismaOrder.subtotal.toNumber(),
    tax: prismaOrder.tax.toNumber(),
    total: prismaOrder.total.toNumber(),
    status: prismaOrder.status as OrderStatus,
    paymentStatus: prismaOrder.paymentStatus as PaymentStatus,
    createdAt: prismaOrder.createdAt,
    updatedAt: prismaOrder.updatedAt,
  };
}

export function toDomainReservation(prismaReservation: PrismaReservation): Reservation {
  return {
    id: prismaReservation.id,
    tableId: prismaReservation.tableId,
    customerId: prismaReservation.customerId,
    startTime: prismaReservation.startTime,
    endTime: prismaReservation.endTime,
    status: prismaReservation.status as ReservationStatus,
    depositAmount: prismaReservation.depositAmount.toNumber(),
    gracePeriodEndsAt: prismaReservation.gracePeriodEndsAt,
  };
}

export function toDomainShift(prismaShift: PrismaShift): Shift {
  return {
    id: prismaShift.id,
    cashierId: prismaShift.cashierId,
    status: prismaShift.status as ShiftStatus,
    amountUnit: prismaShift.amountUnit,
    openingFloat: prismaShift.openingFloat.toNumber(),
    closingFloat: prismaShift.closingFloat?.toNumber(),
    openedAt: prismaShift.openedAt,
    closedAt: prismaShift.closedAt ?? undefined,
  };
}
