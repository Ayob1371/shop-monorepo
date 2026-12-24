import { Reservation, ReservationStatus } from '../domain/types';
import { ReservationConflictError, ForbiddenError } from '../domain/errors';
import { orderRepository } from '../infrastructure/prisma';
import { toDomainReservation } from '../domain/mappers';

export class ReservationService {
  private readonly HOURLY_RATE = 50000;
  private readonly DEPOSIT_PERCENTAGE = 0.30;
  private readonly GRACE_PERIOD_MINUTES = 15;
  private readonly PENDING_EXPIRY_MINUTES = 10;

  public async createReservation(data: {
    tableId: string;
    customerId: string;
    startTime: Date;
    durationHours: number;
  }, shopId: string): Promise<Reservation> {
    const endTime = new Date(data.startTime.getTime() + data.durationHours * 60 * 60 * 1000);
    const gracePeriodEndsAt = new Date(data.startTime.getTime() + this.GRACE_PERIOD_MINUTES * 60 * 1000);
    
    const depositAmount = (this.HOURLY_RATE * data.durationHours) * this.DEPOSIT_PERCENTAGE;

    return orderRepository.executeAtomicTransaction(async (tx) => {
      // A reservation must never attach a customer owned by another shop.
      const customer = await tx.customer.findFirst({
        where: { id: data.customerId, shopId },
        select: { id: true },
      });
      if (!customer) {
        throw new ForbiddenError('Customer does not belong to the selected shop.');
      }

      // اسکوپ مستأجری: چک تداخل فقط در همین فروشگاه — «میز ۱» دو رستوران مستقل‌اند
      const existing = await tx.reservation.findFirst({
        where: {
          shopId,
          tableId: data.tableId,
          status: { in: [ReservationStatus.CONFIRMED, ReservationStatus.PENDING] },
          OR: [
            { startTime: { lte: endTime }, endTime: { gte: data.startTime } },
          ],
        },
      });

      if (existing) {
        throw new ReservationConflictError(data.tableId, data.startTime);
      }

      const reservation = await tx.reservation.create({
        data: {
          shopId,
          tableId: data.tableId,
          customerId: data.customerId,
          startTime: data.startTime,
          endTime,
          status: ReservationStatus.PENDING,
          depositAmount,
          gracePeriodEndsAt,
        },
      });

      return toDomainReservation(reservation);
    });
  }

  public async processNoShowJobs(): Promise<void> {
    const now = new Date();
    const pendingExpiryTime = new Date(now.getTime() - this.PENDING_EXPIRY_MINUTES * 60 * 1000);

    await orderRepository.executeAtomicTransaction(async (tx) => {
      const expiredConfirmed = await tx.reservation.findMany({
        where: {
          status: ReservationStatus.CONFIRMED,
          gracePeriodEndsAt: { lt: now },
        },
      });

      for (const res of expiredConfirmed) {
        await tx.reservation.update({
          where: { id: res.id },
          data: { status: ReservationStatus.NO_SHOW },
        });
      }

      const expiredPending = await tx.reservation.findMany({
        where: {
          status: ReservationStatus.PENDING,
          createdAt: { lt: pendingExpiryTime },
        },
      });

      for (const res of expiredPending) {
        await tx.reservation.update({
          where: { id: res.id },
          data: { status: ReservationStatus.CANCELLED },
        });
      }
    });
  }
}

export const reservationService = new ReservationService();
