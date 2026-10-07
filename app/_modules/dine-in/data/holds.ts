'use client';

import type { HoldContract, TableRefContract } from '@contracts';
import { DINE_IN_TABLES } from './tables';
import { getShopConfig } from '@contracts';

/**
 * The hold registry — time-boxed locks on dining surfaces (dine-in owns
 * the table domain; reservation, POS and the QR flow create holds
 * here through module doors), the mock of the future holds procedure. House store pattern
 * (useSyncExternalStore + stable server snapshot), no persist: holds
 * are server truth; a reload is a re-sync.
 *
 * Domain rules mirrored here:
 * - ONE active hold per tableRef (createHold rejects a second).
 * - untilISO: online reservations hold until slot start + grace;
 *   walk-in / qr-extend holds until the guest's stated time.
 * - expireLapsed() auto-frees tables whose hold has passed — lapsed
 *   holds vanish while LIVE SESSIONS are untouched (a seated guest
 *   keeps the table; the promise expiring is not an eviction). At
 *   backend-v2 a worker owns this; here the 30s board pulse calls it.
 * - A lapsed hold's deposit is noted for the guest's next bill
 *   (frontend note only — backend-v2 owns the real policy).
 */
export type HoldRecord = HoldContract;

export interface HoldsState {
  holds: HoldRecord[];
}

const EMPTY: HoldsState = { holds: [] };
let state: HoldsState = EMPTY;
let seeded = false;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeHolds(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getHoldsState(): HoldsState {
  return state;
}

/** Stable server snapshot — always the same empty reference. */
export function getServerHoldsState(): HoldsState {
  return EMPTY;
}

function lookupTable(refId: string): TableRefContract | undefined {
  return DINE_IN_TABLES.find((table) => table.refId === refId);
}

/** Public lookup — components resolve a bed id to its canonical ref. */
export function tableByRefId(refId: string): TableRefContract | undefined {
  return lookupTable(refId);
}

/** "20:30" → today at that time (+1 day if already past), + grace. */
export function untilForSlot(slotLabel: string): string {
  const [hh, mm] = slotLabel.split(':').map((part) => Number(part));
  const at = new Date();
  at.setHours(hh ?? 0, mm ?? 0, 0, 0);
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
  at.setMinutes(at.getMinutes() + getShopConfig().holdGraceMinutes);
  return at.toISOString();
}

/** Stated-stay hold: now + hours. */
export function untilForHours(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60_000).toISOString();
}

/** Idempotent demo seed — one online reservation + one QR extension. */
export function seedDemoHolds(): void {
  if (seeded) return;
  seeded = true;
  const bed4 = lookupTable('bed-4');
  const cabin1 = lookupTable('cabin-1');
  if (bed4 === undefined || cabin1 === undefined) return;
  state = {
    holds: [
      {
        tableRef: bed4,
        guestName: 'مریم صادقی',
        guestPhone: '0912***4471',
        untilISO: untilForSlot('20:30'),
        depositAmount: getShopConfig().depositAmount,
        depositSettled: false,
        source: 'online-reservation',
      },
      {
        tableRef: cabin1,
        guestName: 'حسین رحیمی',
        guestPhone: '0935***1120',
        untilISO: untilForHours(2),
        depositAmount: getShopConfig().depositAmount,
        depositSettled: true,
        source: 'qr-extend',
      },
    ],
  };
  emit();
}

/** One ACTIVE hold per tableRef — a second attempt is a no-op. */
export function createHold(input: {
  tableRef: TableRefContract;
  guestName: string;
  guestPhone: string;
  untilISO: string;
  depositAmount: number;
  depositSettled: boolean;
  source: HoldContract['source'];
}): void {
  if (findActiveByRefId(state, input.tableRef.refId) !== undefined) return;
  const hold: HoldRecord = { ...input };
  state = { holds: [hold, ...state.holds] };
  emit();
}

export function findActiveByRefId(
  current: HoldsState,
  refId: string,
): HoldRecord | undefined {
  return current.holds.find(
    (hold) => hold.tableRef.refId === refId && new Date(hold.untilISO).getTime() > Date.now(),
  );
}

/** Guest search for the desk: name OR phone fragment → active holds. */
export function findByGuest(current: HoldsState, query: string): HoldRecord[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [];
  return current.holds.filter(
    (hold) =>
      new Date(hold.untilISO).getTime() > Date.now() &&
      (hold.guestName.toLowerCase().includes(q) || hold.guestPhone.includes(q)),
  );
}

/**
 * Auto-free: lapsed holds leave the registry (their deposit note is the
 * next bill's problem — mock). Returns what was removed so callers can
 * toast. LIVE SESSIONS ARE NOT TOUCHED.
 */
export function expireLapsed(): HoldRecord[] {
  const now = Date.now();
  const lapsed = state.holds.filter(
    (hold) => new Date(hold.untilISO).getTime() <= now,
  );
  if (lapsed.length === 0) return [];
  state = {
    holds: state.holds.filter((hold) => new Date(hold.untilISO).getTime() > now),
  };
  emit();
  return lapsed;
}