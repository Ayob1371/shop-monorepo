import { router, protectedProcedure } from '@shop/core';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { PurchasingService } from '../services/purchasing.service';
import { prisma } from '@shop/database';
import { DomainError } from '../domain/errors';

const purchasingService = new PurchasingService(prisma);

export const purchasingRouter = router({
  createSupplier: protectedProcedure
    .input(z.object({
      name: z.string(),
      phone: z.string().optional(),
      address: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      try {
        // ایجاد مستقیم تامین‌کننده در دیتابیس
        const supplier = await prisma.supplier.create({ data: input });
        return { id: supplier.id, name: supplier.name };
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to create supplier.',
        });
      }
    }),

  createPurchaseInvoice: protectedProcedure
    .input(z.object({
      invoiceNumber: z.string(),
      supplierId: z.string(),
      warehouseId: z.string(),
      date: z.date(),
      description: z.string().optional(),
      items: z.array(z.object({
        ingredientId: z.string(),
        quantity: z.number().nonnegative(),
        unitPrice: z.number().nonnegative(),
      })).min(1)
    }))
    .mutation(async ({ input }) => {
      try {
        return await purchasingService.createPurchaseInvoice(input);
      } catch (error) {
        if (error instanceof DomainError) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: error.message,
            cause: error.code,
          });
        }
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred while processing the purchase invoice.',
        });
      }
    }),
});
