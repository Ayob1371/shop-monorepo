'use client';

/**
 * Orders store — persisted to localStorage (survives refresh), same
 * external-store pattern as cart/session. Server snapshot returns a STABLE
 * empty reference (lesson: unstable snapshots cause infinite re-renders).
 * v2: swaps to @api after the melt.
 */
import { useSyncExternalStore } from 'react';
import type { DeliveryAddress } from '@cart';

export interface OrderLine {
  id: string;
  nameFa: string;
  nameEn: string;
  price: number;
  quantity: number;
}

export interface OrderRecord {
  paymentMethod: 'online' | 'pos' | 'wallet';
  paymentPending: boolean;
  id: string;
  createdAtISO: string;
  lines: OrderLine[];
  total: number;
  address: DeliveryAddress;
}

const STORAGE_KEY = 'shop_orders';
const EMPTY: OrderRecord[] = [];
const listeners = new Set<() => void>();
let cache: OrderRecord[] | null = null;

function isOrderRecord(value: unknown): value is OrderRecord {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.createdAtISO === 'string' &&
    Array.isArray(c.lines) &&
    typeof c.total === 'number' &&
    typeof c.address === 'object' &&
    c.address !== null
  );
}

function loadAll(): OrderRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    return parsed.filter(isOrderRecord);
  } catch {
    return EMPTY;
  }
}

function persist(all: OrderRecord[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Private mode — orders stay session-only.
  }
}

function getAll(): OrderRecord[] {
  if (cache === null) cache = loadAll();
  return cache;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Places an order into history (newest first) and returns it. */
export function placeOrder(
  lines: OrderLine[],
  address: DeliveryAddress,
  paymentMethod: 'online' | 'pos' | 'wallet' = 'pos',
): OrderRecord {
  const total = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const order: OrderRecord = {
    id: `ORD-${Date.now().toString(36).toUpperCase()}`,
    createdAtISO: new Date().toISOString(),
    lines: lines.map((line) => ({ ...line })),
    total,
    paymentMethod,
    paymentPending: paymentMethod !== 'pos',
    address: { ...address },
  };
  const all = [order, ...getAll()];
  persist(all);
  cache = all;
  for (const listener of listeners) listener();
  return order;
}

export function useOrders(): { orders: OrderRecord[]; count: number } {
  const orders = useSyncExternalStore(subscribe, getAll, () => EMPTY);
  return { orders, count: orders.length };
}
