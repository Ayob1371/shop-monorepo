import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  redisConstructor: vi.fn(() => ({ quit: vi.fn(), disconnect: vi.fn() })),
  queueConstructor: vi.fn(() => ({ close: vi.fn() })),
}));

vi.mock('ioredis', () => ({
  default: mocks.redisConstructor,
}));

vi.mock('bullmq', () => ({
  Queue: mocks.queueConstructor,
}));

describe('inventory queue lifecycle', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6379');
    mocks.redisConstructor.mockClear();
    mocks.queueConstructor.mockClear();
  });

  it('does not open Redis or create a BullMQ queue when the module is imported', async () => {
    await import('../queue');

    expect(mocks.redisConstructor).not.toHaveBeenCalled();
    expect(mocks.queueConstructor).not.toHaveBeenCalled();
  });

  it('creates the Redis connection and queue only when requested', async () => {
    const { getInventoryQueue } = await import('../queue');

    expect(mocks.redisConstructor).not.toHaveBeenCalled();
    expect(mocks.queueConstructor).not.toHaveBeenCalled();

    const firstQueue = getInventoryQueue();
    const secondQueue = getInventoryQueue();

    expect(firstQueue).toBe(secondQueue);
    expect(mocks.redisConstructor).toHaveBeenCalledTimes(1);
    expect(mocks.redisConstructor).toHaveBeenCalledWith(
      'redis://127.0.0.1:6379',
      { maxRetriesPerRequest: null },
    );
    expect(mocks.queueConstructor).toHaveBeenCalledTimes(1);
    expect(mocks.queueConstructor).toHaveBeenCalledWith(
      'inventory-deduction-queue',
      { connection: expect.any(Object) },
    );
  });
});
