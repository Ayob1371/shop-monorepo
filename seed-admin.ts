import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

// Local development bootstrap only. Never use this script in production.
const ARGON2 = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('seed-admin is disabled in production.');
  }

  const initialPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!initialPassword || initialPassword.length < 16) {
    throw new Error('Set SEED_ADMIN_PASSWORD to a unique password of at least 16 characters.');
  }

  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@shop.local';
  const passwordHash = await hash(initialPassword, ARGON2);

  const admin = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name: 'Shop Owner',
      passwordHash,
      role: 'ADMIN',
      warehouseIds: [],
    },
  });

  const shop = await prisma.shop.upsert({
    where: { domain: 'main.local' },
    update: {},
    create: {
      name: 'Main Test Shop',
      domain: 'main.local',
      ownerId: admin.id,
    },
  });

  await prisma.shopMembership.upsert({
    where: { userId_shopId: { userId: admin.id, shopId: shop.id } },
    update: { role: 'OWNER', status: 'ACTIVE' },
    create: {
      userId: admin.id,
      shopId: shop.id,
      role: 'OWNER',
      status: 'ACTIVE',
      warehouseIds: [],
    },
  });

  console.log('✓ Development owner:', admin.email);
  console.log('✓ Shop:', shop.name, '-', shop.domain);
  console.log('Password is not printed. Keep SEED_ADMIN_PASSWORD private.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
