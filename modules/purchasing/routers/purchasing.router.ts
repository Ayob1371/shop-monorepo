import { router } from '@shop/core';
import { protectedProcedure, Permission } from '@shop/module-auth';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { PurchasingService } from '../services/purchasing.service';
import { prisma } from '@shop/database';
import { DomainError } from '../domain/errors';

const purchasingService = new PurchasingService(prisma);

// نگاشت خطاهای دامنه به کدهای صحیح tRPC — قبلاً همه به BAD_REQUEST یا 500 تبدیل می‌شدند
function mapPurchasingError(err: unknown): never {
  if (err instanceof TRPCError) throw err;
  if (err instanceof DomainError) {
    const code =
      err.code === 'SUPPLIER_NOT_FOUND' ||
      err.code === 'INGREDIENT_NOT_FOUND' ||
      err.code === 'WAREHOUSE_NOT_FOUND'
        ? 'NOT_FOUND'
        : err.code === 'DUPLICATE_INVOICE'
          ? 'CONFLICT'
          : 'BAD_REQUEST';
    throw new TRPCError({ code, message: err.message });
  }
  throw err;
}

export const purchasingRouter = router({
  createSupplier: protectedProcedure(Permission.INVENTORY_MANAGE_SUPPLIER)
    .input(z.object({
      name: z.string(),
      phone: z.string().optional(),
      address: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        const supplier = await prisma.supplier.create({ data: { ...input, shopId: ctx.user.shopId } });
        return { id: supplier.id, name: supplier.name };
      } catch (error) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to create supplier.',
        });
      }
    }),

  createPurchaseInvoice: protectedProcedure(
    Permission.INVENTORY_ADJUST,
    (input: { warehouseId: string }) => ({ warehouseId: input.warehouseId })
  )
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
    .mutation(async ({ ctx, input }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }
      try {
        return await purchasingService.createPurchaseInvoice(input, ctx.user.shopId);
      } catch (error) {
        mapPurchasingError(error);
      }
    }),
});
