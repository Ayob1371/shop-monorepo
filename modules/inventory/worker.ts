import { Worker, Job, UnrecoverableError } from 'bullmq';
import { Prisma } from '@prisma/client';
import { prisma } from '@shop/database';
import { getRedisConnection } from './queue';
import { StockDeductionService } from './services/StockDeductionService';
import { InsufficientStockError, RecipeNotFoundError, InvalidOrderQuantityError } from './domain/errors';

interface DeductionJobData {
  items: Array<{ menuItemId: string; quantityOrdered: number }>;
  kitchenWarehouseId: string;
  referenceId: string;
  shopId: string;
}

export const startInventoryWorker = () => {
  const worker = new Worker<DeductionJobData>(
    'inventory-deduction-queue',
    async (job: Job<DeductionJobData>) => {
      const { items, kitchenWarehouseId, referenceId, shopId } = job.data;
      console.log(`[Worker] Processing ${items.length} inventory lines for Order: ${referenceId}`);

      try {
        await prisma.$transaction(
          async (tx) => {
            // A cancelled/processed order must never consume stock on a late or duplicate delivery.
            const order = await tx.order.findFirst({
              where: { id: referenceId, shopId, status: 'PENDING' },
              select: { id: true },
            });
            if (!order) return;

            const deductionService = new StockDeductionService(tx);
            for (const item of items) {
              await deductionService.executeDeduction({
                shopId,
                menuItemId: item.menuItemId,
                orderQuantity: item.quantityOrdered,
                warehouseId: kitchenWarehouseId,
                referenceId,
              });
            }

            // All recipe lines and the status transition commit or roll back together.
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
          err instanceof InvalidOrderQuantityError;
        const isOrderNotFoundError =
          err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';

        if (isBusinessError || isOrderNotFoundError) {
          throw new UnrecoverableError(err instanceof Error ? err.message : String(err));
        }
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
