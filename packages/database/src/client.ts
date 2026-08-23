// External Imports
import { PrismaClient } from '@prisma/client';

// Constants & Enums
const globalForPrisma = global as unknown as {
  prisma: PrismaClient | undefined;
};

// Main Logic Implementation
const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['query'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

// Exports
export { prisma };
