import type {
  ShiftClosePreviewContract,
  ShiftContract,
  ShiftLiveSummaryContract,
} from '@contracts';

/** Module-side alias per the README map — components consume this name. */
export type ShiftRecord = ShiftContract;


/**
 * Shift store + mock data layer (the module's ONLY data touchpoint).
 * Mutations mirror the backend ShiftService in name and rule:
 * - openShift: at most ONE open shift per cashier (backend raises
 *   ShiftAlreadyOpenError; the UI only offers the form when none is).
 * - closeShift: expected = openingFloat + paidSalesTotal; a discrepancy
 *   over 0.01 becomes an AuditLog WARNING server-side — locally it lands
 *   in the discrepancies map so history can badge it.
 *
 * Persist deliberately ABSENT: shifts are server truth; a reload is a
 * re-sync (same decision as the kitchen board).
 */
export interface ShiftsState {
  shifts: ShiftContract[];
  summary: ShiftLiveSummaryContract;
  /**
   * shiftId → signed cash discrepancy (Toman). MELT GAP: shifts.list
   * must expose this per closed shift (AuditLog join or recompute);
   * this map is mock-only.
   */
  discrepancies: ReadonlyMap<string, number>;
}

const EMPTY_SHIFTS: ShiftContract[] = [];
const EMPTY_MAP: ReadonlyMap<string, number> = new Map();
const ZERO_SUMMARY: ShiftLiveSummaryContract = { orderCount: 0, paidSalesTotal: 0 };
const IDLE: ShiftsState = {
  shifts: EMPTY_SHIFTS,
  summary: ZERO_SUMMARY,
  discrepancies: EMPTY_MAP,
};

let state: ShiftsState = IDLE;
let seeded = false;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeShifts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getShiftsState(): ShiftsState {
  return state;
}

/** Stable server snapshot — always the same idle reference. */
export function getServerShiftsState(): ShiftsState {
  return IDLE;
}

function minutesAgoISO(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

/** Idempotent demo seed — one open shift + two closed (clean, 15k short). */
export function seedDemoShifts(): void {
  if (seeded) return;
  seeded = true;
  const discrepancies = new Map<string, number>();
  discrepancies.set('shift-098', -15_000);
  state = {
    shifts: [
      {
        id: 'shift-101',
        status: 'OPEN',
        amountUnit: 'TOMAN',
        cashierId: 'user-admin',
        cashierName: 'کاوه',
        openingFloat: 500_000,
        openedAtISO: minutesAgoISO(185),
      },
      {
        id: 'shift-099',
        status: 'CLOSED',
        amountUnit: 'TOMAN',
        cashierId: 'user-admin',
        cashierName: 'کاوه',
        openingFloat: 500_000,
        closingFloat: 1_850_000,
        openedAtISO: minutesAgoISO(2 * 24 * 60 + 400),
        closedAtISO: minutesAgoISO(2 * 24 * 60),
      },
      {
        id: 'shift-098',
        status: 'CLOSED',
        amountUnit: 'TOMAN',
        cashierId: 'user-admin',
        cashierName: 'کاوه',
        openingFloat: 300_000,
        closingFloat: 990_000,
        openedAtISO: minutesAgoISO(3 * 24 * 60 + 300),
        closedAtISO: minutesAgoISO(3 * 24 * 60),
      },
    ],
    summary: { orderCount: 14, paidSalesTotal: 1_320_000 },
    discrepancies,
  };
  emit();
}

/** Mirror of ShiftService.openShift — one OPEN shift per cashier. */
export function openShift(openingFloat: number): void {
  if (state.shifts.some((shift) => shift.status === 'OPEN')) return;
  const shift: ShiftContract = {
    id: `shift-${Date.now()}`,
    status: 'OPEN',
    amountUnit: 'TOMAN',
    cashierId: 'user-admin',
    cashierName: 'کاوه',
    openingFloat,
    openedAtISO: new Date().toISOString(),
  };
  state = {
    shifts: [shift, ...state.shifts],
    summary: ZERO_SUMMARY,
    discrepancies: EMPTY_MAP,
  };
  emit();
}

/**
 * Pre-close reconciliation preview — the SAME math as
 * ShiftService.closeShift (expected = openingFloat + paidSalesTotal).
 * Preview only: the backend recomputes authoritatively on melt day.
 */
export function previewClose(countedCash: number): ShiftClosePreviewContract {
  const open = state.shifts.find((shift) => shift.status === 'OPEN');
  const expectedCash = (open?.openingFloat ?? 0) + state.summary.paidSalesTotal;
  return {
    expectedCash,
    countedCash,
    discrepancy: countedCash - expectedCash,
  };
}

/** Mirror of ShiftService.closeShift: close, record discrepancy, zero summary. */
export function closeShift(closingFloat: number): void {
  const open = state.shifts.find((shift) => shift.status === 'OPEN');
  if (open === undefined) return;
  const expectedCash = open.openingFloat + state.summary.paidSalesTotal;
  const discrepancy = closingFloat - expectedCash;
  const discrepancies = new Map(state.discrepancies);
  if (Math.abs(discrepancy) > 0.01) {
    discrepancies.set(open.id, discrepancy);
  }
  state = {
    shifts: state.shifts.map((shift) =>
      shift.id === open.id
        ? { ...shift, status: 'CLOSED', closingFloat, closedAtISO: new Date().toISOString() }
        : shift,
    ),
    summary: ZERO_SUMMARY,
    discrepancies,
  };
  emit();
}
