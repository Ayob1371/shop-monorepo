'use client';

/**
 * Cart store — the single source of truth for items in the basket.
 * Same external-store pattern as session/lang/count (SSR-safe snapshots).
 * v2: merges with the backend orders module after the melt.
 */
import { useSyncExternalStore } from 'react';

export interface CartLine {
  id: string;
  nameFa: string;
  nameEn: string;
  price: number;
  quantity: number;
  /** Menu photo — rides into the order for live tracker thumbnails. */
  imageUrl?: string;
  /** Recipe prep minutes — feeds the ETA planner after placement. */
  prepMinutes?: number;
}

let lines: CartLine[] = [];

/** Stable empty reference — getServerSnapshot must return the SAME array
   identity between renders, or React re-renders forever. */
const EMPTY_LINES: CartLine[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function getSnapshot(): CartLine[] {
  return lines;
}

function getServerSnapshot(): CartLine[] {
  return EMPTY_LINES;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function addItem(item: Omit<CartLine, 'quantity'>, quantity = 1): void {
  const existing = lines.find((line) => line.id === item.id);
  if (existing === undefined) {
    lines = [...lines, { ...item, quantity }];
  } else {
    lines = lines.map((line) =>
      line.id === item.id ? { ...line, quantity: line.quantity + quantity } : line,
    );
  }
  emit();
}

export function setQuantity(id: string, quantity: number): void {
  if (quantity <= 0) {
    removeItem(id);
    return;
  }
  lines = lines.map((line) => (line.id === id ? { ...line, quantity } : line));
  emit();
}

export function removeItem(id: string): void {
  lines = lines.filter((line) => line.id !== id);
  emit();
}

export function clearCart(): void {
  lines = [];
  emit();
}

export function useCart(): {
  lines: CartLine[];
  count: number;
  total: number;
} {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return {
    lines: current,
    count: current.reduce((sum, line) => sum + line.quantity, 0),
    total: current.reduce((sum, line) => sum + line.price * line.quantity, 0),
  };
}
