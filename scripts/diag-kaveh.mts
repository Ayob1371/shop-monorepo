// diag-kaveh.mts — ریشه‌یابی لاگین کاوه
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

const users = await p.user.findMany({
  where: { name: { contains: 'کاوه' } },
  select: { id: true, name: true, mobile: true, role: true, active: true, passwordHash: true, createdAt: true },
});
console.log('KAVEH_ROWS:', JSON.stringify(users, null, 1));

const all = await p.user.findMany({
  orderBy: { createdAt: 'desc' },
  take: 6,
  select: { name: true, mobile: true, role: true, active: true, createdAt: true },
});
console.log('RECENT_USERS:', JSON.stringify(all, null, 1));

const audits = await p.loginAudit.findMany({
  orderBy: { createdAt: 'desc' },
  take: 10,
  select: { email: true, userId: true, role: true, ok: true, ip: true, createdAt: true },
});
console.log('AUDITS:', JSON.stringify(audits, null, 1));

await p.$disconnect();
