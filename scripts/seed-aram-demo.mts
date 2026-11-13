// seed-aram-demo.mts — ساخت حساب‌های نمایشی پس از هر ریست دیتابیس کداسپیس
// اجرا:  set -a; . ./.env; set +a; npx tsx scripts/seed-aram-demo.mts
import { PrismaClient } from '@prisma/client';
import { AuthService } from '../modules/auth/src/services/AuthService';

const prisma = new PrismaClient();

const ADMIN_MOBILE = '09045079825';
const ADMIN_PASS = process.env.ADMIN_PASS ?? 'Aram@1404';
const DEMO_MOBILE = '09111111111';
const DEMO_PASS = process.env.DEMO_PASS ?? 'Customer@1404';

async function main() {
  const adminHash = await AuthService.hashPassword(ADMIN_PASS);
  await prisma.user.upsert({
    where: { email: `${ADMIN_MOBILE}@mobile.aram.local` },
    update: { passwordHash: adminHash, role: 'ADMIN', mobile: ADMIN_MOBILE },
    create: {
      email: `${ADMIN_MOBILE}@mobile.aram.local`,
      mobile: ADMIN_MOBILE,
      name: 'مدیر رستوران',
      passwordHash: adminHash,
      role: 'ADMIN',
    },
  });
  console.log('admin ready:', ADMIN_MOBILE);

  const demoHash = await AuthService.hashPassword(DEMO_PASS);
  await prisma.user.upsert({
    where: { email: 'demo@aram.local' },
    update: { passwordHash: demoHash, role: 'CUSTOMER', mobile: DEMO_MOBILE },
    create: {
      email: 'demo@aram.local',
      mobile: DEMO_MOBILE,
      name: 'مشتری نمونه',
      passwordHash: demoHash,
      role: 'CUSTOMER',
    },
  });
  console.log('demo customer ready:', DEMO_MOBILE);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
