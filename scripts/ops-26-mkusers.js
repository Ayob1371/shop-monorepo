// ساخت حساب‌های تست پرسنل برای سناریوهای نقش — فقط محیط توسعه
const { PrismaClient } = require('@prisma/client');
const { hash } = require('@node-rs/argon2');
const p = new PrismaClient();
(async () => {
  const users = [
    { mobile: '09120000001', name: 'مدیر آزمایشی', role: 'ADMIN', pw: 'AramTest1' },
    { mobile: '09120000002', name: 'کاسیر آزمایشی', role: 'CASHIER', pw: 'AramTest2' },
  ];
  for (const u of users) {
    const data = { mobile: u.mobile, email: u.mobile + '@mobile.aram.local', name: u.name, role: u.role, passwordHash: await hash(u.pw), active: true };
    const saved = await p.user.upsert({ where: { mobile: u.mobile }, create: data, update: { passwordHash: data.passwordHash, active: true } });
    console.log('OK', saved.mobile, saved.role);
  }
  await p.$disconnect();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
