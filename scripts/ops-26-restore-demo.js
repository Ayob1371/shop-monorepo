// بازگرداندن وضعیت دمو بعد از ریست دیتابیس: صندوقدار ارشد + دو آیتم منو
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
(async () => {
  await p.user.update({
    where: { mobile: '09120000002' },
    data: { sections: ['pos', 'accounting'], sectionsManaged: true },
  });
  console.log('OK senior-cashier sections restored');
  const count = await p.menuItem.count();
  if (count === 0) {
    await p.menuItem.createMany({
      data: [
        { id: 'test-kabab', category: 'main', name: 'کباب آزمایشی', price: 250000, prepMinutes: 12 },
        { id: 'test-drink', category: 'drink', name: 'نوشیدنی آزمایشی', price: 60000, prepMinutes: 3 },
      ],
    });
    console.log('OK 2 demo menu items created');
  }
  const staff = await p.user.findMany({ where: { role: { not: 'CUSTOMER' } }, select: { mobile: true, role: true, sections: true, sectionsManaged: true } });
  console.log(JSON.stringify(staff));
  await p.$disconnect();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
