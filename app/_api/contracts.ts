/**
 * Domain contracts — the single source of truth for every data shape that
 * crosses a module boundary (or will cross one, on delivery day).
 *
 * Rules of this file:
 * - Types ONLY. No logic, no mock values, no React, no imports.
 * - Every type here is the contract the backend will fulfil on delivery
 *   day; modules consume the SHAPE, data files consume (mock) or fetch
 *   (real) the values.
 * - Changing a field here must surface as a compile error in every module
 *   it affects — that is the point.
 */

/* ── Catalog (home) ─────────────────────────────────────────── */

export type CategoryId = 'starter' | 'main' | 'dessert' | 'drink';

export interface CategoryContract {
  id: CategoryId;
  fa: string;
  en: string;
}

/**
 * Admin-facing tags — rendered as small badges on cards/sheets.
 * The admin panel owns this list after the melt (v2); the UI only
 * knows how to PRESENT each tag, never hard-codes items.
 */
export type MenuItemTag = 'spicy' | 'vegan' | 'popular' | 'new' | 'seafood';

export interface MenuItemContract {
  id: string;
  category: CategoryId;
  nameFa: string;
  nameEn: string;
  /** Current selling price (Toman) — server-side truth after the melt. */
  price: number;
  /** Original price, shown struck-through when higher than price. */
  msrp?: number;
  /** Minutes — a REAL field from the recipe system. */
  prepMinutes: number;
  /** Admin-managed photo (public/menu/<id> for now) — swap freely. */
  imageUrl?: string;
  descFa?: string;
  descEn?: string;
  tags?: MenuItemTag[];
}

/* ── Cart & delivery (cart) ─────────────────────────────────── */

export interface DeliveryAddressContract {
  /** Device GPS coordinates — present only when the user granted access. */
  lat?: number;
  lng?: number;
  /** Human-readable address (reverse-geocoded or typed manually). */
  label: string;
  note?: string;
  /** Which path produced this address — for the UI badge and logs. */
  source: 'gps' | 'manual';
}

/* ── Orders (cart ↔ orders) ─────────────────────────────────── */

export interface OrderLineContract {
  id: string;
  nameFa: string;
  nameEn: string;
  price: number;
  quantity: number;
  /** Menu photo — rides with the line so trackers can show thumbnails. */
  imageUrl?: string;
  /** Recipe preparation minutes — feeds the live ETA planner. */
  prepMinutes?: number;
}

export interface OrderContract {
  id: string;
  createdAtISO: string;
  lines: OrderLineContract[];
  total: number;
  address: DeliveryAddressContract;
}

/* ── Reservation (reservation) ──────────────────────────────── */

export type ZoneId = 'stage' | 'window' | 'garden';

export interface ZoneContract {
  id: ZoneId;
  fa: string;
  en: string;
}

export interface BedContract {
  id: string;
  /** Seating capacity — enforced by the guests stepper max. */
  capacity: number;
  zone: ZoneId;
  nameFa: string;
  nameEn: string;
  /** Position on the floor plan, percent of panel size (spatial —
   *  physical coordinates on purpose; direction flips must not move beds). */
  x: number;
  y: number;
  /** v2: admin-provided photo; layered CSS art until then. */
  imageUrl?: string;
}

export interface TimeSlotContract {
  /** 24h label, e.g. "20:30". */
  label: string;
  /** Start time as ISO — the admin schedule will provide these. */
  startISO: string;
}

/* ── Live event (home banner) ───────────────────────────────── */

export interface LiveEventContract {
  titleFa: string;
  titleEn: string;
  artistFa: string;
  artistEn: string;
  startISO: string;
  endISO: string;
  /** v2: admin-provided poster; layered CSS art until then. */
  imageUrl?: string;
}

/* ── Payment (cart ↔ orders) ────────────────────────────────── */

export type PaymentMethod = 'online' | 'pos' | 'wallet';

/* ── Dine-in context (dine-in) ─────────────────────────────── */

export type TableKind = 'bed' | 'cabin' | 'gazebo' | 'gazebo-open' | 'glass';

export interface TableRefContract {
  kind: TableKind;
  /** Stable reference used in URLs, QR AND barcode payloads, e.g. "bed-3". */
  refId: string;
  /** Display label, e.g. «تخت ۳». */
  displayName: string;
}

export type DiningMode = 'delivery' | 'dine-in';

/* ── Favorites (home) ───────────────────────────────────────── */

export interface FavoriteRefContract {
  /** Menu item id — the full item is resolved by the home module. */
  itemId: string;
}

/* ── Kitchen (kitchen) ──────────────────────────────────────── */

/**
 * The board-facing slice of the backend OrderStatus enum — DRAFT/HELD
 * never reach the kitchen, and DEDUCTED/DEDUCTION_FAILED are stock-system
 * outcomes, not kitchen states. Transitions are one-way:
 * PENDING → PREPARING → READY → COMPLETED (CANCELLED from the first two).
 */
export type TicketStatus = 'PENDING' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';

/** Mirrors the backend PaymentStatus enum 1:1 — shared with the future POS module. */
export type PaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'REFUNDED';

/**
 * Order channel, DERIVED — the Order model carries no channel field.
 * Rule: tableId present → dine-in; deliveryAddress present → delivery;
 * otherwise → pickup. The backend repeats this exact rule on melt day.
 */
export type KitchenChannel = 'dine-in' | 'delivery' | 'pickup';

export interface KitchenTicketLineContract {
  productId: string;
  nameFa: string;
  nameEn: string;
  quantity: number;
  /** Guest note, e.g. "بدون پیاز" — the most-read field in any kitchen. */
  notes?: string;
}

export interface KitchenTicketContract {
  /** Stock gate: preparation is blocked until recipe-based deduction succeeds. */
  inventoryState?: 'WAITING' | 'READY' | 'FAILED';
  inventoryFailureReason?: string;
  id: string;
  /** Board display code, e.g. "#042" — mirrors the guest-facing ORD codes. */
  code: string;
  status: TicketStatus;
  paymentStatus: PaymentStatus;
  channel: KitchenChannel;
  createdAtISO: string;
  lines: KitchenTicketLineContract[];
  /** Present only for dine-in tickets — the bed/cabin display label. */
  tableLabel?: string;
}

/* ── Shifts (shifts) ────────────────────────────────────────── */

/** Mirrors the backend ShiftStatus enum 1:1. */
export type ShiftStatus = 'OPEN' | 'CLOSED';

export interface ShiftContract {
  id: string;
  status: ShiftStatus;
  /**
   * MELT GAP: Shift.cashierId has no relation to User in the schema —
   * the display name must be joined server-side on delivery day.
   * Until then the mock data layer fills cashierName.
   */
  cashierId: string;
  cashierName?: string;
  /** Unit used to enter the shift amounts; stored float values are canonical Rial. NULL means legacy ambiguity. */
  amountUnit: 'RIAL' | 'TOMAN' | null;
  openingFloat: number;
  closingFloat?: number;
  openedAtISO: string;
  closedAtISO?: string;
}

/** Server-derived totals for the live shift card. */
export interface ShiftLiveSummaryContract {
  /** Orders attached to this shift, any payment status. */
  orderCount: number;
  /** Sum of PAID order totals — the exact aggregate ShiftService.closeShift uses. */
  paidSalesTotal: number;
}

/**
 * Pre-close reconciliation preview. The frontend computes the SAME math
 * as ShiftService.closeShift (expected = openingFloat + paidSalesTotal;
 * discrepancy = counted − expected) purely to PREVIEW before committing.
 * The backend recomputes authoritatively and writes an AuditLog WARNING
 * when |discrepancy| exceeds 0.01 — the UI says so verbatim.
 */
export interface ShiftClosePreviewContract {
  expectedCash: number;
  countedCash: number;
  discrepancy: number;
}

/* ── Reservation holds (reservation) ─────────────────────── */

/**
 * A time-boxed lock on a dining surface: an online reservation, a
 * walk-in check-in promise, or a QR 'staying longer' extension. One
 * ACTIVE hold per tableRef — the UI treats the table as reserved
 * while the hold lives. v1 DECISIONS: the deposit is mock (cash at
 * check-in, 'pay at arrival' online) and a lapsed hold auto-frees
 * the table, its deposit noted for the next bill — the backend
 * re-owns both policies at backend-v2.
 */
export interface HoldContract {
  tableRef: TableRefContract;
  guestName: string;
  guestPhone: string;
  /** Hold lives until this instant (slot start + grace, or the guest's stated stay). */
  untilISO: string;
  /** Toman — 0 means no deposit taken. */
  depositAmount: number;
  depositSettled: boolean;
  source: 'online-reservation' | 'walk-in' | 'qr-extend';
}

/**
 * Per-shop settings — editable by admin/cashier and AuditLogged on
 * change (v2 DECISION, same policy as the time-surcharge rate). Mock
 * values live in shared/lib/shopConfig.ts until the admin panel lands.
 */
export interface ShopConfigContract {
  /** Toman per STARTED hour past the free grace period. */
  surchargeRate: number;
  /** Toman deposit asked when a stay exceeds one hour. */
  depositAmount: number;
  /** Minutes a reserved table is held past its slot before auto-free. */
  holdGraceMinutes: number;
  /** Free first-hour window for seated sessions, in minutes. */
  surchargeGraceMinutes: number;
}

/* ── POS (pos) ──────────────────────────────────────────────── */

/**
 * How the CASHIER settled an order — deliberately distinct from the
 * guest-facing PaymentMethod (the guest's cart choice). 'soft-pos' =
 * smart terminal via the soft-check API; 'manual-card' = cashier
 * confirms a printed terminal receipt by hand; 'online' = guest paid
 * via QR themselves, the cashier only verifies.
 */
export type PaymentSettlement = 'online' | 'soft-pos' | 'manual-card' | 'cash';

export interface PosOrderLineContract {
  productId: string;
  nameFa: string;
  nameEn: string;
  quantity: number;
  /** Per-unit price (Toman). */
  unitPrice: number;
  notes?: string;
}

export interface PosOrderContract {
  id: string;
  code: string;
  status: TicketStatus;
  paymentStatus: PaymentStatus;
  /** Explicit unit snapshot persisted on the order; null means legacy/unknown. */
  amountUnit: 'RIAL' | 'TOMAN' | null;
  /** Current shop display preference; null means keep the source unit/unknown label. */
  displayAmountUnit?: 'RIAL' | 'TOMAN' | null;
  /** Presentation-only amounts in displayAmountUnit; source fields below remain authoritative for mutations. */
  displaySubtotal?: number;
  displayTax?: number;
  displayTotal?: number;
  displayLines?: Array<{ productId: string; unitPrice: number }>; 
  /** Pre-tax amount in amountUnit — mirrors Order.subtotal; the discount math needs it. */
  subtotal: number;
  /** 9% VAT in amountUnit — mirrors Order.tax. */
  tax: number;
  total: number;
  createdAtISO: string;
  lines: PosOrderLineContract[];
  tableLabel?: string;
  /**
   * MELT GAP: the Order model has no payment-method column (README
   * QUESTION) — the mock fills it; the backend must add method + RRN.
   */
  settlement?: PaymentSettlement;
  /** Terminal tracking number — present after a successful card payment. */
  rrn?: string;
}

export interface PosPaymentRequestContract {
  orderId: string;
  orderCode: string;
  amount: number;
}

/**
 * Soft-check terminal reply. Card data NEVER reaches this system —
 * PIN and card contents stay inside the PCI device; we only learn the
 * outcome it reports.
 */
export type PosPaymentResultContract =
  | { success: true; rrn: string; traceNo: string; maskedPan?: string; atISO: string }
  | { success: false; failedReason: string };

export interface SeatedSessionContract {
  id: string;
  tableRef: TableRefContract;
  customerName: string;
  customerPhone: string;
  checkedInAtISO: string;
  closedAtISO?: string;
  status: 'ACTIVE' | 'CLOSED';
  /** The session's folio: every order placed from this table. */
  orders: PosOrderContract[];
  /**
   * Computed at checkout: every STARTED hour past the free grace period
   * × the shop's time rate. v2 DECISION: the rate is a per-shop SETTING
   * editable by admin/cashier (or both) and AuditLogged on change —
   * never a hard-coded value.
   */
  timeSurcharge: number;
}

export interface WalkInOrderDraftContract {
  lines: PosOrderLineContract[];
  /** Present when the order belongs to a seated session's table. */
  tableRef?: TableRefContract;
}
