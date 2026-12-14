import { Worker, Job, UnrecoverableError } from 'bullmq';
import { Prisma } from '@prisma/client';
import { prisma } from '@shop/database';
import { getRedisConnection } from './queue';
import { StockDeductionService } from './services/StockDeductionService';
import { InsufficientStockError, RecipeNotFoundError, InvalidOrderQuantityError } from './domain/errors';

interface DeductionJobData {
  menuItemId: string;
  quantityOrdered: number;
  kitchenWarehouseId: string;
  referenceId: string;
  shopId: string;
}

export const startInventoryWorker = () => {
  const worker = new Worker<DeductionJobData>(
    'inventory-deduction-queue',
    async (job: Job<DeductionJobData>) => {
      const { menuItemId, quantityOrdered, kitchenWarehouseId, referenceId, shopId } = job.data;
      console.log(`[Worker] Processing deduction for Order: ${referenceId}`);

      try {
        await prisma.$transaction(
          async (tx) => {
            const deductionService = new StockDeductionService(tx);
            await deductionService.executeDeduction({
              shopId,
              menuItemId,
              orderQuantity: quantityOrdered,
              warehouseId: kitchenWarehouseId,
              referenceId,
            });

            // آپدیت وضعیت سفارش دقیقاً داخل تراکنش — با گارد مستأجری؛
            // count===0 یعنی سفارش یا وجود ندارد یا متعلق به فروشگاه دیگری است
            const updated = await tx.order.updateMany({
              where: { id: referenceId, shopId, status: 'PENDING' },
              data: { status: 'DEDUCTED', failureReason: null },
            });
            if (updated.count === 0) {
              throw new Error(`Order ${referenceId} not found in shop ${shopId} — possible cross-tenant reference.`);
            }
          },
          {
            timeout: 15000,
            maxWait: 20000,
          }
        );

        console.log(`[Worker] ✅ Successfully processed Order: ${referenceId}`);
      } catch (err) {
        const isBusinessError =
          err instanceof InsufficientStockError ||
          err instanceof RecipeNotFoundError ||
          err instanceof InvalidOrderQuantityError;

        const isOrderNotFoundError =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2025';

        if (isBusinessError || isOrderNotFoundError) {
          throw new UnrecoverableError(err instanceof Error ? err.message : String(err));
        }

        throw err;
      }
    },
    {
      connection: getRedisConnection(),
      concurrency: 5,
      lockDuration: 60000
    }
  );

  worker.on('failed', async (job, err) => {
    if (!job) return;

    const referenceId = job.data.referenceId;

    if (err instanceof UnrecoverableError) {
      console.error(`[Worker] 🚫 Business Rule Violation for Job ${job.id}:`, err.message);

      if (referenceId) {
        await prisma.order.updateMany({
          where: { id: referenceId, shopId: job.data.shopId, status: 'PENDING' },
          data: { status: 'DEDUCTION_FAILED', failureReason: err.message },
        }).catch(dbErr => console.error('[Worker] Failed to update order status:', dbErr));
      }
    } else {
      console.error(`[Worker] ⚠️ System Error processing Job ${job.id}:`, err);

      if (referenceId && job.attemptsMade >= (job.opts.attempts || 1)) {
        await prisma.order.updateMany({
          where: { id: referenceId, shopId: job.data.shopId, status: 'PENDING' },
          data: { status: 'DEDUCTION_FAILED', failureReason: 'System error: ' + err.message },
        }).catch(dbErr => console.error('[Worker] Failed to update order status:', dbErr));
      }
    }
  });

  worker.on('error', (err) => {
    console.error('[Worker] Redis/worker runtime error:', err);
  });

  return worker;
};
