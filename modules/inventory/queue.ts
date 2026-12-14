import { Queue } from 'bullmq';
import IORedis from 'ioredis';

const QUEUE_NAME = 'inventory-deduction-queue';

let redisConnection: IORedis | undefined;
let inventoryQueue: Queue | undefined;

/**
 * Create the Redis connection only when a queue/worker actually needs it.
 * Importing an API router must not open a network connection as a side effect.
 */
export const getRedisConnection = (): IORedis => {
  if (!redisConnection) {
    const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
    redisConnection = new IORedis(redisUrl, {
      maxRetriesPerRequest: null,
    });
  }

  return redisConnection;
};

/** Lazily create the inventory queue on the first enqueue request. */
export const getInventoryQueue = (): Queue => {
  if (!inventoryQueue) {
    inventoryQueue = new Queue(QUEUE_NAME, {
      connection: getRedisConnection(),
    });
  }

  return inventoryQueue;
};

/** Close resources for an orderly process shutdown. */
export const closeInventoryQueueResources = async (): Promise<void> => {
  if (inventoryQueue) {
    await inventoryQueue.close();
    inventoryQueue = undefined;
  }

  if (redisConnection) {
    await redisConnection.quit();
    redisConnection = undefined;
  }
};
