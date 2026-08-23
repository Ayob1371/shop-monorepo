import { Shift, ShiftStatus } from '../domain/types';
import { ShiftClosedError, ForbiddenError } from '../domain/errors';
import { orderRepository } from '../infrastructure/prisma';
import { toDomainShift } from '../domain/mappers';

export class ShiftService {
  public async openShift(cashierId: string, openingFloat: number): Promise<Shift> {
    return orderRepository.executeAtomicTransaction(async (tx) => {
      const openShift = await tx.shift.findFirst({
        where: { cashierId, status: ShiftStatus.OPEN },
      });

      if (openShift) {
        throw new Error('Cashier already has an open shift.');
      }

      const shift = await tx.shift.create({
        data: {
          cashierId,
          status: ShiftStatus.OPEN,
          openingFloat,
          openedAt: new Date(),
        },
      });

      return toDomainShift(shift);
    });
  }

  public async closeShift(shiftId: string, requestingCashierId: string, closingFloat: number): Promise<Shift> {
    return orderRepository.executeAtomicTransaction(async (tx) => {
      const shift = await tx.shift.findUnique({ where: { id: shiftId } });

      if (!shift || shift.status === ShiftStatus.CLOSED) {
        throw new ShiftClosedError(shiftId);
      }

      if (shift.cashierId !== requestingCashierId) {
        throw new ForbiddenError('You can only close your own shift.');
      }

      const cashSalesResult = await tx.order.aggregate({
        where: { shiftId: shiftId, paymentStatus: 'PAID' },
        _sum: { total: true },
      });
      
      const cashSalesTotal = cashSalesResult._sum.total?.toNumber() ?? 0;
      const expectedCash = shift.openingFloat.toNumber() + cashSalesTotal;
      const discrepancy = closingFloat - expectedCash;

      const updatedShift = await tx.shift.update({
        where: { id: shiftId },
        data: {
          status: ShiftStatus.CLOSED,
          closingFloat,
          closedAt: new Date(),
        },
      });

      if (Math.abs(discrepancy) > 0.01) {
        await tx.auditLog.create({
          data: {
            entityType: 'SHIFT',
            entityId: shiftId,
            userId: requestingCashierId,
            reason: `Cash discrepancy detected: Expected ${expectedCash}, Counted ${closingFloat}`,
            severity: 'WARNING',
          },
        });
      }

      return toDomainShift(updatedShift);
    });
  }
}

export const shiftService = new ShiftService();
