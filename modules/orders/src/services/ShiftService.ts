import { Shift, ShiftAmountUnit, ShiftStatus } from '../domain/types';
import { ShiftClosedError, ForbiddenError, ShiftAlreadyOpenError, DomainError } from '../domain/errors';
import { toCanonicalRial } from '../../../core-finance/domain/amount-unit';
import { orderRepository } from '../infrastructure/prisma';
import { toDomainShift } from '../domain/mappers';

export class ShiftService {
  public async openShift(shopId: string, cashierId: string, openingFloat: number, amountUnit: ShiftAmountUnit): Promise<Shift> {
    let openingFloatRial: number;
    try {
      openingFloatRial = toCanonicalRial(openingFloat, amountUnit);
    } catch {
      throw new DomainError('Opening float must be a non-negative safe integer in the selected unit.', 400, 'INVALID_SHIFT_AMOUNT');
    }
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
          amountUnit,
          openingFloat: openingFloatRial,
          openedAt: new Date(),
        },
      });

      return toDomainShift(shift);
    });
  }

  public async closeShift(
    shopId: string,
    shiftId: string,
    requestingCashierId: string,
    _closingFloat: number,
    amountUnit: ShiftAmountUnit,
  ): Promise<Shift> {
    return orderRepository.executeAtomicTransaction(async (tx) => {
      const shift = await tx.shift.findFirst({ where: { id: shiftId, shopId } });
      if (!shift || shift.status === ShiftStatus.CLOSED) throw new ShiftClosedError(shiftId);
      if (shift.cashierId !== requestingCashierId) {
        throw new ForbiddenError('You can only close your own shift.');
      }
      if (shift.amountUnit === null) {
        throw new DomainError('This legacy shift has no verified amount unit and cannot be closed through the legacy route.', 409, 'SHIFT_UNIT_UNKNOWN');
      }
      if (shift.amountUnit !== amountUnit) {
        throw new DomainError('Closing amount unit must match the unit selected when the shift was opened.', 400, 'SHIFT_AMOUNT_UNIT_MISMATCH');
      }
      // PaymentAllocation and Refund still lack an enforced amount-unit contract
      // across every writer. Never reconcile or close using mixed/unknown units.
      throw new DomainError(
        'Shift closing is temporarily disabled on this legacy route until payment allocations and refunds are verified as canonical Rial.',
        409,
        'SHIFT_RECONCILIATION_NOT_READY',
      );
    });
  }
}

export const shiftService = new ShiftService();
