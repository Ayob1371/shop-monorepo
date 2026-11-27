// تطبیق دقیق اعداد خلاصهٔ مالی با دیتابیس — راستی‌آزمایی دستی
import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const since = new Date(Date.now() - 1 * 86_400_000);
const orders = await p.order.findMany({
  where: { createdAt: { gte: since } },
  select: { id: true, total: true, paidAmount: true, paymentStatus: true, customerId: true, createdAt: true },
  orderBy: { createdAt: 'asc' },
});
let total = 0, paid = 0, unpaid = 0, partial = 0, count = 0;
for (const o of orders) {
  count++;
  total += Number(o.total);
  paid += Math.min(Number(o.paidAmount), Number(o.total));
  if (o.paymentStatus === 'UNPAID') unpaid += Number(o.total) - Number(o.paidAmount);
  if (o.paymentStatus === 'PARTIALLY_PAID') partial += Number(o.total) - Number(o.paidAmount);
  console.log(o.createdAt.toISOString(), o.paymentStatus, 'total', Number(o.total), 'paid', Number(o.paidAmount), o.customerId ? 'credit' : 'walkin');
}
const [exp, cashIn, cashOut, settle] = await Promise.all([
  p.expense.aggregate({ _sum: { amount: true }, where: { createdAt: { gte: since } } }),
  p.cashMovement.aggregate({ _sum: { amount: true }, where: { createdAt: { gte: since }, kind: 'IN' } }),
  p.cashMovement.aggregate({ _sum: { amount: true }, where: { createdAt: { gte: since }, kind: 'OUT' } }),
  p.customerPayment.aggregate({ _sum: { amount: true }, where: { createdAt: { gte: since } } }),
]);
console.log('COUNT', count, '| TOTAL', total, '| PAID', paid, '| OPEN-DEBT', unpaid + partial);
console.log('EXPENSES', Number(exp._sum.amount ?? 0), '| CASH-IN', Number(cashIn._sum.amount ?? 0), '| CASH-OUT', Number(cashOut._sum.amount ?? 0), '| SETTLE', Number(settle._sum.amount ?? 0));
await p.$disconnect();
