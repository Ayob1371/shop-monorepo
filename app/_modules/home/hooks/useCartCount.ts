'use client';

/**
 * v1 cart as UI-state only (full cart module comes with orders).
 * Same external-store pattern as session/lang — snapshot-safe for SSR.
 */
import { useSyncExternalStore } from 'react';

let count = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function getCartCount(): number {
  return count;
}

export function addToCart(quantity: number = 1): void {
  count += quantity;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCartCount(): number {
  return useSyncExternalStore(subscribe, getCartCount, () => 0);
}
