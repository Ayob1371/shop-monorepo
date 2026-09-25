import type { PosOrderRecord } from '@pos';
import { getCancelledOrders } from '@pos';
import { getSessionsState, seedDemoSessions } from '@pos';
import { getHoldsState, seedDemoHolds } from '@dinein';

/**
 * Admin analytics — DERIVED from the live registries (orders, sessions,
 * holds) via module doors. No duplicated data: the numbers here are the
 * sum of the same stores the staff operates. Purchases are mock seed
 * only (purchasing module — REMOVE AT MELT, real figures come from
 * purchasing after backend-v2).
 */
export interface PurchaseMock {
  id: string;
  supplier: string;
  total: number;
  daysAgo: number;
}

export interface AdminStats {
  totalRevenue: number;
  onlineRevenue: number;
  counterRevenue: number;
  orderCount: number;
  cancelledCount: number;
  avgTicket: number;
  biggestTicket: number;
  sessionsActive: number;
  holdsActive: number;
  depositsTotal: number;
  purchasesTotal: number;
  grossMargin: number;
}

const PURCHASES: readonly PurchaseMock[] = [
  { id: 'po-1', supplier: 'تأمین گوشت مرکزی', total: 2_400_000, daysAgo: 3 },
  { id: 'po-2', supplier: 'بازار سبزیجات', total: 850_000, daysAgo: 2 },
  { id: 'po-3', supplier: 'لبنیات صبح', total: 420_000, daysAgo: 1 },
];

export function getPurchases(): readonly PurchaseMock[] {
  return PURCHASES;
}

function ordersRevenueSum(orders: readonly PosOrderRecord[]): number {
  return orders.reduce((sum, order) => sum + order.total, 0);
}

export function computeAdminStats(orders: readonly PosOrderRecord[]): AdminStats {
  const paid = orders.filter((order) => order.paymentStatus === 'PAID');
  const online = paid.filter((order) => order.settlement === 'online');
  const counter = paid.filter(
    (order) => order.settlement === 'cash' || order.settlement === 'soft-pos' || order.settlement === 'manual-card',
  );
  const totals = paid.map((order) => order.total);
  const totalRevenue = ordersRevenueSum(paid);
  const sessionsState = getSessionsState();
  const holdsState = getHoldsState();
  const purchasesTotal = PURCHASES.reduce((sum, entry) => sum + entry.total, 0);
  return {
    totalRevenue,
    onlineRevenue: ordersRevenueSum(online),
    counterRevenue: ordersRevenueSum(counter),
    orderCount: orders.length,
    cancelledCount: getCancelledOrders().length,
    avgTicket: totals.length === 0 ? 0 : Math.round(totalRevenue / totals.length),
    biggestTicket: totals.length === 0 ? 0 : Math.max(...totals),
    sessionsActive: sessionsState.sessions.filter((session) => session.status === 'ACTIVE').length,
    holdsActive: holdsState.holds.length,
    depositsTotal: holdsState.holds.reduce((sum, hold) => sum + hold.depositAmount, 0),
    purchasesTotal,
    grossMargin: purchasesTotal === 0 ? 0 : Math.round(((totalRevenue - purchasesTotal) / totalRevenue) * 100),
  };
}

/** Demo bootstrap for the admin page — delegates to the source stores. */
export function seedAdminDemo(): void {
  seedDemoSessions();
  seedDemoHolds();
}
