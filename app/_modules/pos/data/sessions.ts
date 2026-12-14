import type {
  PaymentSettlement,
  PosOrderContract,
  SeatedSessionContract,
  TableRefContract,
} from '@contracts';
import { getShopConfig } from '@contracts';
import { DINE_IN_TABLES } from '@dinein';

/** Module-side alias per the README map — components consume this name. */
export type SeatedSessionRecord = SeatedSessionContract;

/**
 * Seated-session folio store + mock data layer (the POS module's session
 * touchpoint). A session is the hotel-style folio of one table stay:
 * guest identity, every order placed from that table, and the time
 * surcharge computed at checkout.
 *
 * Domain rules mirrored in the mock:
 * - checkIn refuses a table that already has an ACTIVE session.
 * - checkOut: the first grace window (shop config) is free; every
 *   STARTED hour past the grace costs the configured rate. Remaining
 *   UNPAID folio orders are settled
 *   in one charge with the chosen settlement path, then the session
 *   closes (status CLOSED + closedAtISO). Data is NEVER deleted — the
 *   freed table simply has no ACTIVE session anymore, so the next guest
 *   (the next QR/barcode scan) starts a fresh one. History stays.
 *
 * TIME POLICY — v2 DECISION (see _api/README.md): grace and rate are a
 * per-shop SETTING, editable by admin/cashier (or both) and AuditLogged
 * on change. These mock constants only stand in for that configuration.
 */
export interface CheckoutPreview {
  durationMinutes: number;
  startedHoursPastGrace: number;
  surcharge: number;
  paidTotal: number;
  remainingTotal: number;
  grandTotal: number;
}

export interface SessionsState {
  sessions: SeatedSessionContract[];
}


export function getTables(): readonly TableRefContract[] {
  return DINE_IN_TABLES;
}

function graceMinutes(): number {
  return getShopConfig().surchargeGraceMinutes;
}

function hourRate(): number {
  return getShopConfig().surchargeRate;
}

function surchargeForMinutes(minutes: number): number {
  const grace = graceMinutes();
  if (minutes <= grace) return 0;
  return Math.ceil((minutes - grace) / 60) * hourRate();
}

const EMPTY: SessionsState = { sessions: [] };
let state: SessionsState = EMPTY;
let seeded = false;
let seq = 905;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeSessions(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSessionsState(): SessionsState {
  return state;
}

/** Stable server snapshot — always the same empty reference. */
export function getServerSessionsState(): SessionsState {
  return EMPTY;
}

function minutesAgoISO(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function nextCode(): string {
  const code = `#${String(seq).padStart(3, '0')}`;
  seq += 1;
  return code;
}

/** Idempotent demo seed — two ACTIVE folios (one past grace) + two CLOSED. */
export function seedDemoSessions(): void {
  if (seeded) return;
  seeded = true;
  state = {
    sessions: [
      {
        id: 'sess-101',
        tableRef: { kind: 'bed', refId: 'bed-3', displayName: 'تخت ۳' },
        customerName: 'زهرا محمدی',
        customerPhone: '0912***4471',
        checkedInAtISO: minutesAgoISO(92),
        status: 'ACTIVE',
        timeSurcharge: 0,
        orders: [
          {
            id: 'sess-101-o1',
            code: '#901',
            status: 'PREPARING',
            paymentStatus: 'PAID',
            amountUnit: 'TOMAN',
            settlement: 'online',
            subtotal: 225_000,
            tax: 20_250,
            total: 245_250,
            createdAtISO: minutesAgoISO(70),
            lines: [
              { productId: 'p-koobideh', nameFa: 'کباب کوبیده', nameEn: 'Koobideh Kebab', quantity: 1, unitPrice: 160_000 },
              { productId: 'p-dood', nameFa: 'دوغ', nameEn: 'Doogh', quantity: 2, unitPrice: 32_500 },
            ],
          },
          {
            id: 'sess-101-o2',
            code: '#902',
            status: 'PENDING',
            paymentStatus: 'UNPAID',
            amountUnit: 'TOMAN',
            subtotal: 95_000,
            tax: 8_550,
            total: 103_550,
            createdAtISO: minutesAgoISO(18),
            lines: [
              { productId: 'p-pizza', nameFa: 'پیتزا مخصوص', nameEn: 'Special Pizza', quantity: 1, unitPrice: 95_000 },
            ],
          },
        ],
      },
      {
        id: 'sess-102',
        tableRef: { kind: 'cabin', refId: 'cabin-2', displayName: 'کابین ۲' },
        customerName: 'امیر کاظمی',
        customerPhone: '0935***8820',
        checkedInAtISO: minutesAgoISO(25),
        status: 'ACTIVE',
        timeSurcharge: 0,
        orders: [
          {
            id: 'sess-102-o1',
            code: '#903',
            status: 'PENDING',
            paymentStatus: 'UNPAID',
            amountUnit: 'TOMAN',
            subtotal: 140_000,
            tax: 12_600,
            total: 152_600,
            createdAtISO: minutesAgoISO(10),
            lines: [
              { productId: 'p-joojeh', nameFa: 'جوجه کباب', nameEn: 'Joojeh Kebab', quantity: 1, unitPrice: 140_000 },
            ],
          },
        ],
      },
      {
        id: 'sess-099',
        tableRef: { kind: 'bed', refId: 'bed-1', displayName: 'تخت ۱' },
        customerName: 'سارا احمدی',
        customerPhone: '0919***3312',
        checkedInAtISO: minutesAgoISO(2 * 24 * 60 + 150),
        closedAtISO: minutesAgoISO(2 * 24 * 60),
        status: 'CLOSED',
        timeSurcharge: 50_000,
        orders: [
          {
            id: 'sess-099-o1',
            code: '#904',
            status: 'COMPLETED',
            paymentStatus: 'PAID',
            amountUnit: 'TOMAN',
            settlement: 'cash',
            subtotal: 180_000,
            tax: 16_200,
            total: 196_200,
            createdAtISO: minutesAgoISO(2 * 24 * 60 + 90),
            lines: [
              { productId: 'p-ghormeh', nameFa: 'قورمه‌سبزی', nameEn: 'Ghormeh Sabzi', quantity: 1, unitPrice: 180_000 },
            ],
          },
        ],
      },
      {
        id: 'sess-098',
        tableRef: { kind: 'bed', refId: 'bed-4', displayName: 'تخت ۴' },
        customerName: 'رضا توکلی',
        customerPhone: '0911***9087',
        checkedInAtISO: minutesAgoISO(3 * 24 * 60 + 190),
        closedAtISO: minutesAgoISO(3 * 24 * 60),
        status: 'CLOSED',
        timeSurcharge: 100_000,
        orders: [
          {
            id: 'sess-098-o1',
            code: '#905',
            status: 'COMPLETED',
            paymentStatus: 'PAID',
            amountUnit: 'TOMAN',
            settlement: 'manual-card',
            rrn: '774512',
            subtotal: 310_000,
            tax: 27_900,
            total: 337_900,
            createdAtISO: minutesAgoISO(3 * 24 * 60 + 120),
            lines: [
              { productId: 'p-joojeh', nameFa: 'جوجه کباب', nameEn: 'Joojeh Kebab', quantity: 2, unitPrice: 155_000 },
            ],
          },
        ],
      },
    ],
  };
  emit();
}

/** Free = no ACTIVE session references it (CLOSED history never blocks). */
export function getFreeTables(current: SessionsState): TableRefContract[] {
  return DINE_IN_TABLES.filter((table) =>
    current.sessions.every(
      (session) => session.status !== 'ACTIVE' || session.tableRef.refId !== table.refId,
    ),
  );
}

/** The barcode-scanner entry: refId → the ACTIVE folio of that table. */
export function findActiveByRefId(
  current: SessionsState,
  refId: string,
): SeatedSessionContract | undefined {
  return current.sessions.find(
    (session) => session.status === 'ACTIVE' && session.tableRef.refId === refId,
  );
}

/** Double-booking guard: one ACTIVE session per table. */
export function checkIn(tableRef: TableRefContract, name: string, phone: string): void {
  if (findActiveByRefId(state, tableRef.refId) !== undefined) return;
  const session: SeatedSessionContract = {
    id: `sess-${Date.now()}`,
    tableRef,
    customerName: name,
    customerPhone: phone,
    checkedInAtISO: new Date().toISOString(),
    status: 'ACTIVE',
    timeSurcharge: 0,
    orders: [],
  };
  state = { sessions: [session, ...state.sessions] };
  emit();
}

const DISHES: readonly { productId: string; nameFa: string; nameEn: string; unitPrice: number }[] = [
  { productId: 'p-ghormeh', nameFa: 'قورمه‌سبزی', nameEn: 'Ghormeh Sabzi', unitPrice: 180_000 },
  { productId: 'p-kookoo', nameFa: 'کوکو سبزی', nameEn: 'Kookoo Sabzi', unitPrice: 85_000 },
  { productId: 'p-falafel', nameFa: 'فلافل', nameEn: 'Falafel', unitPrice: 16_000 },
  { productId: 'p-chai', nameFa: 'چای', nameEn: 'Tea', unitPrice: 18_000 },
];

/**
 * Demo-only: a fresh UNPAID order lands in the folio, as if the guest
 * had scanned the QR on the physical menu. REMOVE AT MELT — real guest
 * orders arrive through the dine-in flow and the list procedure.
 */
export function spawnSimulatedSessionOrder(sessionId: string): void {
  const session = state.sessions.find((entry) => entry.id === sessionId);
  if (session === undefined || session.status !== 'ACTIVE') return;
  const dish = DISHES[Math.floor(Math.random() * DISHES.length)];
  if (dish === undefined) return;
  const TAX_RATE = 0.09;
  const subtotal = dish.unitPrice;
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
  const order: PosOrderContract = {
    id: `sord-${Date.now()}`,
    code: nextCode(),
    status: 'PENDING',
    paymentStatus: 'UNPAID',
            amountUnit: 'TOMAN',
    subtotal,
    tax,
    total: subtotal + tax,
    createdAtISO: new Date().toISOString(),
    lines: [{ ...dish, quantity: 1 }],
  };
  state = {
    sessions: state.sessions.map((entry) =>
      entry.id === sessionId ? { ...entry, orders: [...entry.orders, order] } : entry,
    ),
  };
  emit();
}

/** Settle ONE folio order (per-order card action). UNPAID only. */
export function settleSessionOrder(
  sessionId: string,
  orderId: string,
  settlement: PaymentSettlement,
  rrn?: string,
): void {
  state = {
    sessions: state.sessions.map((session) =>
      session.id === sessionId
        ? {
            ...session,
            orders: session.orders.map((order) =>
              order.id === orderId && order.paymentStatus !== 'PAID'
                ? { ...order, paymentStatus: 'PAID',
            amountUnit: 'TOMAN', settlement, rrn }
                : order,
            ),
          }
        : session,
    ),
  };
  emit();
}

/** Pure read for the checkout overlay — same math the commit will use. */
export function previewCheckout(sessionId: string): CheckoutPreview | null {
  const session = state.sessions.find(
    (entry) => entry.id === sessionId && entry.status === 'ACTIVE',
  );
  if (session === undefined) return null;
  const durationMinutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(session.checkedInAtISO).getTime()) / 60_000),
  );
  const startedHoursPastGrace =
    durationMinutes > graceMinutes() ? Math.ceil((durationMinutes - graceMinutes()) / 60) : 0;
  const surcharge = startedHoursPastGrace * hourRate();
  const paidTotal = session.orders
    .filter((order) => order.paymentStatus === 'PAID')
    .reduce((sum, order) => sum + order.total, 0);
  const remainingTotal = session.orders
    .filter((order) => order.paymentStatus !== 'PAID')
    .reduce((sum, order) => sum + order.total, 0);
  return {
    durationMinutes,
    startedHoursPastGrace,
    surcharge,
    paidTotal,
    remainingTotal,
    grandTotal: remainingTotal + surcharge,
  };
}

/**
 * Close the folio: settle every UNPAID order with the chosen path,
 * freeze the time surcharge, stamp closedAt — then the table is free
 * for the next guest. History keeps the whole folio.
 */
export function checkOut(
  sessionId: string,
  settlement: PaymentSettlement,
  rrn?: string,
): void {
  const preview = previewCheckout(sessionId);
  if (preview === null) return;
  state = {
    sessions: state.sessions.map((session) => {
      if (session.id !== sessionId || session.status !== 'ACTIVE') return session;
      return {
        ...session,
        status: 'CLOSED',
        closedAtISO: new Date().toISOString(),
        timeSurcharge: preview.surcharge,
        orders: session.orders.map((order) =>
          order.paymentStatus !== 'PAID'
            ? { ...order, paymentStatus: 'PAID',
            amountUnit: 'TOMAN', settlement, rrn }
            : order,
        ),
      };
    }),
  };
  emit();
}
