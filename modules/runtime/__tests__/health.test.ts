import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const redis = {
    connect: vi.fn(),
    ping: vi.fn(),
    disconnect: vi.fn(),
  };

  return {
    databaseQuery: vi.fn(),
    redis,
    redisConstructor: vi.fn(() => redis),
  };
});

vi.mock('@shop/database', () => ({
  prisma: {
    $queryRaw: mocks.databaseQuery,
  },
}));

vi.mock('ioredis', () => ({
  default: mocks.redisConstructor,
}));

import { GET } from '../../../app/api/health/route';

describe('GET /api/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.databaseQuery.mockResolvedValue([{ '?column?': 1 }]);
    mocks.redis.connect.mockResolvedValue(undefined);
    mocks.redis.ping.mockResolvedValue('PONG');
    mocks.redis.disconnect.mockReturnValue(undefined);
  });

  it('returns 200 when PostgreSQL and Redis are available', async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.dependencies).toEqual({ database: 'ok', redis: 'ok' });
    expect(mocks.databaseQuery).toHaveBeenCalledTimes(1);
    expect(mocks.redis.connect).toHaveBeenCalledTimes(1);
    expect(mocks.redis.ping).toHaveBeenCalledTimes(1);
    expect(mocks.redis.disconnect).toHaveBeenCalledTimes(1);
  });

  it('reports PostgreSQL unavailable without hiding Redis health', async () => {
    mocks.databaseQuery.mockRejectedValueOnce(new Error('database credentials must not leak'));
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe('degraded');
    expect(body.dependencies).toEqual({ database: 'unavailable', redis: 'ok' });
    expect(JSON.stringify(body)).not.toContain('credentials');
    expect(mocks.redis.disconnect).toHaveBeenCalledTimes(1);
  });

  it('reports Redis unavailable without hiding PostgreSQL health', async () => {
    mocks.redis.connect.mockRejectedValueOnce(new Error('redis connection details must not leak'));
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe('degraded');
    expect(body.dependencies).toEqual({ database: 'ok', redis: 'unavailable' });
    expect(JSON.stringify(body)).not.toContain('connection details');
    expect(mocks.redis.disconnect).toHaveBeenCalledTimes(1);
  });
});
