// Imports
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, authedProcedure } from './trpc';
import { DeliveryService } from '../services/DeliveryService';
import { DeliveryZoneService } from '../services/DeliveryZoneService';
import { prisma } from '@shop/database';
import { DomainError, OutOfDeliveryRadiusError, DeliveryConfigNotFoundError } from '../domain/errors';

// Constants
const deliveryService = new DeliveryService(prisma);
const deliveryZoneService = new DeliveryZoneService(prisma);

// Component / Service Logic
export const deliveryRouter = router({
  validateLocation: authedProcedure
    .input(z.object({
      lat: z.number(),
      lng: z.number(),
      address: z.string(),
    }))
    .mutation(async ({ input }) => {
      try {
        return await deliveryService.validateCustomerLocation(input);
      } catch (error) {
        if (error instanceof OutOfDeliveryRadiusError) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        }
        if (error instanceof DeliveryConfigNotFoundError) {
          throw new TRPCError({ code: 'NOT_FOUND', message: error.message });
        }
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred while validating location.' });
      }
    }),

  updateRadius: authedProcedure
    .input(z.object({
      radiusKm: z.number().min(1).max(100),
    }))
    .mutation(async ({ input }) => {
      try {
        return await deliveryZoneService.updateDeliveryRadius(input.radiusKm);
      } catch (error) {
        if (error instanceof DomainError) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        }
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Failed to update delivery radius.' });
      }
    }),
});
