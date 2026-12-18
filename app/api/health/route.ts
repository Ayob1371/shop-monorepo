import { NextResponse } from 'next/server';
import IORedis from 'ioredis';
import { prisma } from '@shop/database';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type DependencyState = 'ok' | 'unavailable';

const checkDatabase = async (): Promise<DependencyState> => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return 'ok';
  } catch {
    return 'unavailable';
  }
};

const checkRedis = async (): Promise<DependencyState> => {
  const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
  const redis = new IORedis(redisUrl, {
    lazyConnect: true,
    connectTimeout: 1500,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });

  try {
    await redis.connect();
    const response = await redis.ping();
    return response === 'PONG' ? 'ok' : 'unavailable';
  } catch {
    return 'unavailable';
  } finally {
    // This is a short-lived probe connection, not the shared queue connection.
    redis.disconnect();
  }
};

/**
 * Readiness endpoint.
 *
 * It intentionally probes PostgreSQL and Redis independently and does not
 * initialize the application's BullMQ Queue or long-lived worker connection.
 * A degraded response still includes each dependency's state for diagnostics.
 */
export async function GET() {
  const [database, redis] = await Promise.all([
    checkDatabase(),
    checkRedis(),
  ]);

  const ready = database === 'ok' && redis === 'ok';

  return NextResponse.json(
    {
      status: ready ? 'ok' : 'degraded',
      checkedAt: new Date().toISOString(),
      dependencies: {
        database,
        redis,
      },
    },
    { status: ready ? 200 : 503 }
  );
}
