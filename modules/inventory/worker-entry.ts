import { prisma } from '@shop/database';
import { getRedisConnection } from './queue';
import { startInventoryWorker } from './worker';

const worker = startInventoryWorker();
let isShuttingDown = false;

const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`[Worker] Received ${signal}; shutting down gracefully.`);

  try {
    await worker.close();
    await getRedisConnection().quit();
    await prisma.$disconnect();
    console.log('[Worker] Shutdown complete.');
  } catch (error) {
    console.error('[Worker] Error during shutdown:', error);
    process.exitCode = 1;
  }
};

process.once('SIGINT', () => { void shutdown('SIGINT'); });
process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
