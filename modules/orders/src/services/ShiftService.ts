import { PaymentDirection, PaymentMethod, PaymentRecordStatus, RefundStatus } from '@prisma/client';
import { Shift, ShiftStatus } from '../domain/types';
import { ShiftClosedError, ForbiddenError, ShiftAlreadyOpenError } from '../domain/errors';
import { orderRepository } from '../infrastructure/prisma';
import { toDomainShift } from '../domain/mappers';

export class ShiftService {
  public async openShift(shopId: string, cashierId: string, openingFloat: number): Promise<Shift> {
    return orderRepository.executeAtomicTransaction(async (tx) => {
      // اسکوپ مستأجری: شیفتِ باز فقط در همین فروشگاه چک می‌شود
      const openShift = await tx.shift.findFirst({
        where: { shopId, cashierId, status: ShiftStatus.OPEN },
      });

      if (openShift) {
        throw new ShiftAlreadyOpenError(cashierId);
      }

      const shift = await tx.shift.create({
        data: {
          shopId,
          cashierId,
          status: ShiftStatus.OPEN,
          openingFloat,
          openedAt: new Date(),
        },
      });

      return toDomainShift(shift);
    });
  }

  public async closeShift(shopId: string, shiftId: string, requestingCashierId: string, closingFloat: number): Promise<Shift> {
    return orderRepository.executeAtomicTransaction(async (tx) => {
      // Tenant scope is enforced on the initial lookup and every related write.
      const shift = await tx.shift.findFirst({ where: { id: shiftId, shopId } });

      if (!shift || shift.status === ShiftStatus.CLOSED) {
        throw new ShiftClosedError(shiftId);
      }

      if (shift.cashierId !== requestingCashierId) {
        throw new ForbiddenError('You can only close your own shift.');
      }

      // Only captured inbound CASH allocations count as cash received.
      // Card, gateway and bank-transfer payments are intentionally excluded.
      const cashReceivedResult = await tx.paymentAllocation.aggregate({
        where: {
          shopId,
          order: { is: { shopId, shiftId } },
          payment: {
            is: {
              shopId,
              direction: PaymentDirection.INBOUND,
              method: PaymentMethod.CASH,
              status: PaymentRecordStatus.CAPTURED,
            },
          },
        },
        _sum: { allocatedAmount: true },
      });

      // Completed refunds of those cash payments reduce the drawer expectation.
      const cashRefundResult = await tx.refund.aggregate({
        where: {
          shopId,
          status: RefundStatus.COMPLETED,
          payment: {
            is: {
              shopId,
              direction: PaymentDirection.INBOUND,
              method: PaymentMethod.CASH,
              allocations: { some: { shopId, order: { is: { shopId, shiftId } } } },
            },
          },
        },
        _sum: { amount: true },
      });

      const cashReceived = cashReceivedResult._sum.allocatedAmount?.toNumber() ?? 0;
      const cashRefunded = cashRefundResult._sum.amount?.toNumber() ?? 0;
      const expectedCash = shift.openingFloat.toNumber() + cashReceived - cashRefunded;
      const discrepancy = closingFloat - expectedCash;

      const updatedShift = await tx.shift.update({
        where: { id: shiftId, shopId },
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
