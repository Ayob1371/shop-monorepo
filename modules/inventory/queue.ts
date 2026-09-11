import { Queue } from 'bullmq';
import IORedis from 'ioredis';

// اتصال به Redis از متغیر محیطی — fallback فقط برای توسعه‌ی لوکال
const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

export const redisConnection = new IORedis(redisUrl, {
  maxRetriesPerRequest: null,
});

// صف اختصاصی انبار
export const inventoryQueue = new Queue('inventory-deduction-queue', {
  connection: redisConnection,
});
