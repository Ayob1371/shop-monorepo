// Imports
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, authedProcedure } from './trpc';
import { protectedProcedure, Permission } from '@shop/module-auth';
import { DeliveryService } from '../services/DeliveryService';
import { DeliveryZoneService } from '../services/DeliveryZoneService';
import { prisma } from '@shop/database';
import { DomainError, OutOfDeliveryRadiusError, DeliveryConfigNotFoundError } from '../domain/errors';

// Constants
const deliveryService = new DeliveryService(prisma);
const deliveryZoneService = new DeliveryZoneService(prisma);

// نگاشت خطاهای دامنه به کدهای صحیح tRPC
function mapDeliveryError(err: unknown): never {
  if (err instanceof TRPCError) throw err;
  if (err instanceof OutOfDeliveryRadiusError) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
  }
  if (err instanceof DeliveryConfigNotFoundError) {
    throw new TRPCError({ code: 'NOT_FOUND', message: err.message });
  }
  if (err instanceof DomainError) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
  }
  throw err;
}

// Component / Service Logic
export const deliveryRouter = router({
  validateLocation: authedProcedure
    .input(z.object({
      // محدوده‌ی جغرافیایی معتبر — خارج از آن، Haversine مقدار بی‌معنا می‌دهد
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      address: z.string().min(1).max(500), // فعلاً ذخیره نمی‌شود — فیچر geocoding آینده
    }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await deliveryService.validateCustomerLocation(input, ctx.user.shopId);
      } catch (error) {
        mapDeliveryError(error);
      }
    }),

  updateRadius: protectedProcedure(Permission.DELIVERY_MANAGE)
    .input(z.object({
      radiusKm: z.number().min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      // NOTE: مدل DeliveryConfig هنوز shopId ندارد (فاز اسکیما) — الان سراسری است؛
      // در فاز اسکیما: shopId-scoped config + Permission اختصاصی DELIVERY_MANAGE
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await deliveryZoneService.updateDeliveryRadius(ctx.user.shopId, input.radiusKm);
      } catch (error) {
        mapDeliveryError(error);
      }
    }),
});
