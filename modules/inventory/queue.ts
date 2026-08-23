import { Queue } from 'bullmq';
import IORedis from 'ioredis';

// اتصال به Redis محلی
export const redisConnection = new IORedis({
  host: '127.0.0.1',
  port: 6379,
  maxRetriesPerRequest: null,
});

// صف اختصاصی انبار
export const inventoryQueue = new Queue('inventory-deduction-queue', {
  connection: redisConnection,
});
