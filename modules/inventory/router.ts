// External Imports
import { z } from 'zod';
import { TRPCError } from '@trpc/server';

// Workspace Internal Imports
import { router } from '@shop/core';
import { protectedProcedure, Permission } from '@shop/module-auth';
import { inventoryQueue } from './queue';
import { prisma } from '@shop/database';
// Main Logic Implementation
export const inventoryRouter = router({
  enqueueOrderDeduction: protectedProcedure(Permission.INVENTORY_ADJUST, (input: { kitchenWarehouseId: string }) => ({ warehouseId: input.kitchenWarehouseId }))
    .input(
      z.object({
        menuItemId: z.string(),
        quantityOrdered: z.number().int().min(1),
        kitchenWarehouseId: z.string(),
        referenceId: z.string().uuid(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }

      // Defense in depth: the warehouse must be owned by this shop.
      const warehouseExists = await prisma.warehouse.findFirst({
        where: { id: input.kitchenWarehouseId, shopId: ctx.user.shopId },
        select: { id: true },
      });
      if (!warehouseExists) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Warehouse not found in this shop.' });
      }

      // دفاع مستأجری: سفارش مرجع باید متعلق به همین فروشگاه باشد
      const orderExists = await prisma.order.findFirst({
        where: { id: input.referenceId, shopId: ctx.user.shopId },
        select: { id: true },
      });
      if (!orderExists) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Order not found in this shop.' });
      }

      const job = await inventoryQueue.add('deduct-stock', {
        ...input,
        shopId: ctx.user.shopId,
      }, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: { age: 3600, count: 1000 },
        removeOnFail: { age: 86400, count: 5000 },
      });

      return { 
        success: true, 
        jobId: job.id, 
        message: "Order queued for inventory deduction." 
      };
    }),

  getDeductionStatus: protectedProcedure(Permission.INVENTORY_READ)
    .input(z.object({ referenceId: z.string().uuid() }))
    .query(async ({ input, ctx }) => {
      if (!ctx.user.shopId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'User is not associated with a shop.' });
      }

      const order = await prisma.order.findFirst({
        where: { 
          id: input.referenceId,
          shopId: ctx.user.shopId // ایزوله‌سازی وضعیت سفارش
        },
        select: { status: true, failureReason: true },
      });

      if (!order) {
        return { status: 'not_found' as const };
      }

      if (order.status === 'DEDUCTED') {
        return { status: 'completed' as const };
      }

      if (order.status === 'DEDUCTION_FAILED') {
        return { 
          status: 'failed' as const, 
          reason: order.failureReason || 'Unknown error' 
        };
      }

      return { status: 'pending' as const };
    }),
});
