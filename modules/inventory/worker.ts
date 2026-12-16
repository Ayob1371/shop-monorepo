import { Worker, Job, UnrecoverableError } from 'bullmq';
import { Prisma } from '@prisma/client';
import { prisma } from '@shop/database';
import { getRedisConnection } from './queue';
import { StockDeductionService } from './services/StockDeductionService';
import { InsufficientStockError, RecipeNotFoundError, InvalidOrderQuantityError } from './domain/errors';

interface DeductionJobData {
  kitchenWarehouseId: string;
  referenceId: string;
  shopId: string;
}

export const startInventoryWorker = () => {
  const worker = new Worker<DeductionJobData>(
    'inventory-deduction-queue',
    async (job: Job<DeductionJobData>) => {
      const { kitchenWarehouseId, referenceId, shopId } = job.data;
      console.log(`[Worker] Processing inventory for Order: ${referenceId}`);

      try {
        await prisma.$transaction(
          async (tx) => {
            // Read authoritative order lines from the database, never from queue payload.
            const order = await tx.order.findFirst({
              where: { id: referenceId, shopId, status: 'PENDING' },
              include: { items: { orderBy: { id: 'asc' } } },
            });
            if (!order) return;
            if (order.items.length === 0) {
              throw new UnrecoverableError('ORDER_HAS_NO_ITEMS_FOR_INVENTORY_DEDUCTION');
            }

            const deductionService = new StockDeductionService(tx);
            for (const item of order.items) {
              if (!item.menuItemId) {
                throw new UnrecoverableError('ORDER_ITEM_MENU_ITEM_ID_REQUIRED');
              }
              await deductionService.executeDeduction({
                shopId,
                menuItemId: item.menuItemId,
                orderQuantity: item.quantity,
                warehouseId: kitchenWarehouseId,
                referenceId: item.id,
                orderId: order.id,
                orderItemId: item.id,
              });
            }

            const updated = await tx.order.updateMany({
              where: { id: referenceId, shopId, status: 'PENDING' },
              data: { status: 'DEDUCTED', failureReason: null },
            });
            if (updated.count === 0) {
              throw new Error(`Order ${referenceId} changed while inventory was being deducted.`);
            }
          },
          { timeout: 30000, maxWait: 20000 },
        );
        console.log(`[Worker] Inventory deduction completed for Order: ${referenceId}`);
      } catch (err) {
        const isBusinessError =
          err instanceof InsufficientStockError ||
          err instanceof RecipeNotFoundError ||
          err instanceof InvalidOrderQuantityError ||
          err instanceof UnrecoverableError;
        const isOrderNotFoundError =
          err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';

        if (isBusinessError || isOrderNotFoundError) {
          throw new UnrecoverableError(err instanceof Error ? err.message : String(err));
        }
        // P2002 from a concurrent duplicate worker is retryable. After the
        // winning transaction commits, the retry observes DEDUCTED and exits.
        throw err;
      }
    },
    { connection: getRedisConnection(), concurrency: 5, lockDuration: 60000 },
  );

  worker.on('failed', async (job, err) => {
    if (!job) return;
    const { referenceId, shopId } = job.data;
    const terminal = err instanceof UnrecoverableError ||
      job.attemptsMade >= (job.opts.attempts || 1);
    if (!terminal) return;

    const reason = err instanceof UnrecoverableError
      ? err.message
      : 'System error: ' + err.message;
    console.error(`[Worker] Inventory deduction failed for Order ${referenceId}:`, reason);
    await prisma.order.updateMany({
      where: { id: referenceId, shopId, status: 'PENDING' },
      data: { status: 'DEDUCTION_FAILED', failureReason: reason },
    }).catch(dbErr => console.error('[Worker] Failed to update order status:', dbErr));
  });

  worker.on('error', (err) => {
    console.error('[Worker] Redis/worker runtime error:', err);
  });

  return worker;
};
