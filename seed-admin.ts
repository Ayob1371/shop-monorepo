import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

// پیکربندی Argon2 هماهنگ با ARGON2_CONFIG ماژول auth
const ARGON2 = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
const prisma = new PrismaClient();

async function main() {
  const passwordHash = await hash('Admin@12345', ARGON2);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@shop.local' },
    update: {},
    create: {
      email: 'admin@shop.local',
      name: 'Super Admin',
      passwordHash,
      role: 'SUPER_ADMIN',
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

  console.log('✓ Admin:', admin.email, '(password: Admin@12345)');
  console.log('✓ Shop:', shop.name, '-', shop.domain);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
