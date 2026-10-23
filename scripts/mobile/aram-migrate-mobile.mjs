// مهاجرت یک‌باره: هر کاربری که mobile ندارد یک شماره یکتا می‌گیرد.
// ادمین اصلی → 09120000000 (رمز همان Admin@12345 قبلی).
// اجرا: node scripts/mobile/aram-migrate-mobile.mjs   (در ریشه کداسپیس)
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function pseudoMobile(seed) {
  // 0912 + ۷ رقم یکتا از هش رشته — تکرارناپذیر در عمل
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const digits = String(h).padStart(10, '7').slice(-7);
  return `0912${digits}`;
}

async function main() {
  const users = await prisma.user.findMany({
    where: { mobile: null },
    select: { id: true, email: true, role: true },
  });
  let fixed = 0;
  for (const u of users) {
    let mobile = u.email === 'admin@shop.local' ? '09120000000' : pseudoMobile(u.id + u.email);
    // اطمینان از یکتایی
    while (await prisma.user.findUnique({ where: { mobile } })) {
      mobile = pseudoMobile(mobile + 'x');
    }
    await prisma.user.update({ where: { id: u.id }, data: { mobile } });
    console.log(`✓ ${u.email} (${u.role}) -> ${mobile}`);
    fixed++;
  }
  console.log(`done — ${fixed} user(s) updated`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
