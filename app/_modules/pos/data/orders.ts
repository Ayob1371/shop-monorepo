import type {
  PaymentSettlement,
  PosOrderContract,
} from '@contracts';

/**
 * POS order store + mock data layer (the module's ONLY order touchpoint).
 * Mutations mirror the backend OrderService in name and math:
 * - markPaid: the melt-day pos.markPaid (README gap) — flips paymentStatus
 *   and records the settlement path + terminal RRN.
 * - applyManualDiscount: same math as OrderService.applyDiscount —
 *   subtotal shrinks, tax recomputed at 9%, total follows; the amount is
 *   kept for the audit badge (backend writes a real AuditLog WARNING).
 * - finalizeOrder: READY → COMPLETED only, per validateStateTransition;
 *   COMPLETED leaves the active list.
 *
 * Persist deliberately ABSENT — server truth, reload is a re-sync.
 */
export type PosOrderRecord = PosOrderContract;

export interface PosState {
  orders: PosOrderRecord[];
  /** orderId → last manual discount amount (mock AuditLog for the badge). */
  discounts: ReadonlyMap<string, number>;
}

const EMPTY_ORDERS: PosOrderRecord[] = [];
const EMPTY_MAP: ReadonlyMap<string, number> = new Map();
const IDLE: PosState = { orders: EMPTY_ORDERS, discounts: EMPTY_MAP };

/** Mirrors OrderService.TAX_RATE — the one place it may live frontend-side. */
const TAX_RATE = 0.09;

let state: PosState = IDLE;
let seeded = false;
let seq = 49;
let cycle = 0;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function subscribePosOrders(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPosState(): PosState {
  return state;
}

/** Stable server snapshot — always the same idle reference. */
export function getServerPosState(): PosState {
  return IDLE;
}

function minutesAgoISO(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function nextCode(): string {
  const code = `#${String(seq).padStart(3, '0')}`;
  seq += 1;
  return code;
}

/** Idempotent demo seed — five orders across every payment path. */
export function seedDemoPosOrders(): void {
  if (seeded) return;
  seeded = true;
  state = {
    orders: [
      {
        id: 'pos-044',
        code: '#044',
        status: 'PENDING',
        paymentStatus: 'UNPAID',
        amountUnit: 'TOMAN',
        subtotal: 320_000,
        tax: 28_800,
        total: 348_800,
        createdAtISO: minutesAgoISO(4),
        lines: [
          { productId: 'p-koobideh', nameFa: 'کباب کوبیده', nameEn: 'Koobideh Kebab', quantity: 2, unitPrice: 160_000 },
        ],
      },
      {
        id: 'pos-045',
        code: '#045',
        status: 'READY',
        paymentStatus: 'UNPAID',
        amountUnit: 'TOMAN',
        subtotal: 180_000,
        tax: 16_200,
        total: 196_200,
        createdAtISO: minutesAgoISO(12),
        tableLabel: 'تخت ۲',
        lines: [
          { productId: 'p-ghormeh', nameFa: 'قورمه‌سبزی', nameEn: 'Ghormeh Sabzi', quantity: 1, unitPrice: 180_000 },
        ],
      },
      {
        id: 'pos-046',
        code: '#046',
        status: 'PREPARING',
        paymentStatus: 'PAID',
        amountUnit: 'TOMAN',
        settlement: 'online',
        subtotal: 95_000,
        tax: 8_550,
        total: 103_550,
        createdAtISO: minutesAgoISO(9),
        lines: [
          { productId: 'p-pizza', nameFa: 'پیتزا مخصوص', nameEn: 'Special Pizza', quantity: 1, unitPrice: 95_000 },
        ],
      },
      {
        id: 'pos-047',
        code: '#047',
        status: 'READY',
        paymentStatus: 'PAID',
        amountUnit: 'TOMAN',
        settlement: 'cash',
        subtotal: 240_000,
        tax: 21_600,
        total: 261_600,
        createdAtISO: minutesAgoISO(20),
        tableLabel: 'کابین ۱',
        lines: [
          { productId: 'p-joojeh', nameFa: 'جوجه کباب', nameEn: 'Joojeh Kebab', quantity: 2, unitPrice: 120_000, notes: 'بدون پیاز' },
        ],
      },
      {
        id: 'pos-048',
        code: '#048',
        status: 'PREPARING',
        paymentStatus: 'PAID',
        amountUnit: 'TOMAN',
        settlement: 'soft-pos',
        rrn: '831254',
        subtotal: 64_000,
        tax: 5_760,
        total: 69_760,
        createdAtISO: minutesAgoISO(6),
        lines: [
          { productId: 'p-falafel', nameFa: 'فلافل', nameEn: 'Falafel', quantity: 4, unitPrice: 16_000 },
        ],
      },
    ],
    discounts: EMPTY_MAP,
  };
  emit();
}

export interface DiscountPreview {
  newSubtotal: number;
  newTax: number;
  newTotal: number;
}

/**
 * Pure read for the pre-apply preview — the SAME math as
 * OrderService.applyDiscount. Returns null when the amount would push
 * the subtotal below zero (backend throws; the UI just disables Apply).
 */
export function previewDiscount(id: string, amount: number): DiscountPreview | null {
  const order = state.orders.find((entry) => entry.id === id);
  if (order === undefined) return null;
  const newSubtotal = order.subtotal - amount;
  if (newSubtotal < 0) return null;
  const newTax = Math.round(newSubtotal * TAX_RATE * 100) / 100;
  const newTotal = newSubtotal + newTax;
  return { newSubtotal, newTax, newTotal };
}

/** Mirror of OrderService.applyDiscount — amount > 0 and ≤ subtotal. */
export function applyManualDiscount(id: string, amount: number): void {
  const preview = previewDiscount(id, amount);
  if (preview === null) return;
  const discounts = new Map(state.discounts);
  discounts.set(id, amount);
  state = {
    discounts,
    orders: state.orders.map((order) =>
      order.id === id
        ? { ...order, subtotal: preview.newSubtotal, tax: preview.newTax, total: preview.newTotal }
        : order,
    ),
  };
  emit();
}

/** The melt-day pos.markPaid — settlement path + terminal RRN recorded. */
export function markPaid(id: string, settlement: PaymentSettlement, rrn?: string): void {
  state = {
    discounts: state.discounts,
    orders: state.orders.map((order) =>
      order.id === id && order.paymentStatus !== 'PAID'
        ? { ...order, paymentStatus: 'PAID',
        amountUnit: 'TOMAN', settlement, rrn }
        : order,
    ),
  };
  emit();
}

/** READY → COMPLETED only (mirror of validateStateTransition); leaves the list. */
export function finalizeOrder(id: string): void {
  const order = state.orders.find((entry) => entry.id === id);
  if (order === undefined || order.status !== 'READY') return;
  state = {
    discounts: state.discounts,
    orders: state.orders.filter((entry) => entry.id !== id),
  };
  emit();
}

const DISHES: readonly { productId: string; nameFa: string; nameEn: string; unitPrice: number }[] = [
  { productId: 'p-ghormeh', nameFa: 'قورمه‌سبزی', nameEn: 'Ghormeh Sabzi', unitPrice: 180_000 },
  { productId: 'p-koobideh', nameFa: 'کباب کوبیده', nameEn: 'Koobideh Kebab', unitPrice: 160_000 },
  { productId: 'p-pizza', nameFa: 'پیتزا مخصوص', nameEn: 'Special Pizza', unitPrice: 95_000 },
  { productId: 'p-kookoo', nameFa: 'کوکو سبزی', nameEn: 'Kookoo Sabzi', unitPrice: 85_000 },
  { productId: 'p-falafel', nameFa: 'فلافل', nameEn: 'Falafel', unitPrice: 16_000 },
];
const TABLES: readonly string[] = ['تخت ۳', 'کابین ۲', 'تخت ۶'];
const STATUSES: readonly PosOrderContract['status'][] = ['PENDING', 'PREPARING', 'READY'];
const PAYMENTS: readonly { paymentStatus: PosOrderContract['paymentStatus']; settlement?: PaymentSettlement }[] = [
  { paymentStatus: 'UNPAID' },
  { paymentStatus: 'UNPAID' },
  { paymentStatus: 'PAID',
        amountUnit: 'TOMAN', settlement: 'online' },
  { paymentStatus: 'PAID',
        amountUnit: 'TOMAN', settlement: 'cash' },
];

/**
 * Demo-only counter order spawner. REMOVE AT MELT — real orders arrive
 * via the kitchen-connected list procedure.
 */
export function spawnSimulatedOrder(): void {
  const index = cycle % DISHES.length;
  const dish = DISHES[index];
  if (dish === undefined) return;
  cycle += 1;
  const status = STATUSES[cycle % STATUSES.length];
  const pay = PAYMENTS[cycle % PAYMENTS.length];
  if (status === undefined || pay === undefined) return;
  const subtotal = dish.unitPrice;
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
  const order: PosOrderRecord = {
    id: `sim-${Date.now()}`,
    code: nextCode(),
    status,
    paymentStatus: pay.paymentStatus,
    amountUnit: 'TOMAN',
    settlement: pay.settlement,
    subtotal,
    tax,
    total: subtotal + tax,
    createdAtISO: new Date().toISOString(),
    lines: [{ ...dish, quantity: 1 }],
    tableLabel: cycle % 2 === 0 ? TABLES[cycle % TABLES.length] : undefined,
  };
  state = { discounts: state.discounts, orders: [order, ...state.orders] };
  emit();
}

/** Admin-side cancellation: the order leaves the active list and is
 *  kept here for the analytics counters (revenue excludes it). */
let cancelledOrders: PosOrderRecord[] = [];

export function adminCancelOrder(id: string): void {
  const order = state.orders.find((entry) => entry.id === id);
  if (order === undefined) return;
  cancelledOrders = [order, ...cancelledOrders];
  state = { discounts: state.discounts, orders: state.orders.filter((entry) => entry.id !== id) };
  emit();
}

export function getCancelledOrders(): PosOrderRecord[] {
  return cancelledOrders;
}
