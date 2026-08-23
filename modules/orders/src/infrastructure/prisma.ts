import { PrismaClient, Prisma } from '@prisma/client';
import { TransactionFailedError } from '../domain/errors';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export class OrderRepository {
  async createOrder(data: Prisma.OrderCreateInput, tx?: Prisma.TransactionClient) {
    const client = tx ?? prisma;
    return client.order.create({ data });
  }

  async updateOrder(id: string, data: Prisma.OrderUpdateInput, tx?: Prisma.TransactionClient) {
    const client = tx ?? prisma;
    return client.order.update({ where: { id }, data });
  }

  async executeAtomicTransaction<T>(
    callback: (tx: Prisma.TransactionClient) => Promise<T>
  ): Promise<T> {
    const MAX_RETRIES = 3;
    let attempt = 0;

    while (attempt < MAX_RETRIES) {
      try {
        return await prisma.$transaction(callback, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          timeout: 10000,
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
          attempt++;
          if (attempt >= MAX_RETRIES) {
            throw new TransactionFailedError('Transaction failed after maximum retries due to concurrent modification.');
          }
          continue;
        }
        throw error;
      }
    }
    throw new TransactionFailedError('Transaction failed unexpectedly.');
  }
}

export const orderRepository = new OrderRepository();
