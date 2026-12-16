import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { QueueEvents, Worker } from 'bullmq';
import IORedis from 'ioredis';
import {
  closeInventoryQueueResources,
  getInventoryQueue,
} from '../queue';

const redisUrl = process.env.REDIS_URL;
const describeIfRedis = redisUrl ? describe : describe.skip;

describeIfRedis('inventory BullMQ Redis integration', () => {
  afterAll(async () => {
    await closeInventoryQueueResources();
  });

  it('delivers a queued job and retries a transient processor failure', async () => {
    const queueName = 'inventory-deduction-queue';
    const jobId = `redis-integration-${randomUUID()}`;
    const connection = new IORedis(redisUrl!, { maxRetriesPerRequest: null });
    const queueEventsConnection = new IORedis(redisUrl!, { maxRetriesPerRequest: null });
    const queue = getInventoryQueue();
    const queueEvents = new QueueEvents(queueName, { connection: queueEventsConnection });
    let attempts = 0;
    const worker = new Worker<{ probeId: string }, string>(
      queueName,
      async (job) => {
        attempts += 1;
        if (attempts === 1) throw new Error('TRANSIENT_REDIS_WORKER_FAILURE');
        return `processed:${job.data.probeId}`;
      },
      { connection, concurrency: 1 },
    );

    try {
      await Promise.all([worker.waitUntilReady(), queueEvents.waitUntilReady()]);
      const job = await queue.add(
        'redis-integration-probe',
        { probeId: jobId },
        {
          jobId,
          attempts: 2,
          backoff: { type: 'fixed', delay: 25 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      );

      const result = await job.waitUntilFinished(queueEvents, 15000);

      expect(result).toBe(`processed:${jobId}`);
      expect(attempts).toBe(2);
    } finally {
      await worker.close();
      await queueEvents.close();
      await connection.quit();
      await closeInventoryQueueResources();
    }
  });
});
