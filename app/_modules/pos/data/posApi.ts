'use client';

/**
 * لایه داده صندوق — سفارش‌های واقعی بک‌اند (aram.pos). امضای توابع عمداً
 * با استور محلی قبلی یکسان است تا کارت‌های سفارش بدون تغییر ساختار وصل شوند.
 */
import { trpcClient } from '@api';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PosOrderContract } from '@contracts';

export type PosOrderRecord = PosOrderContract;

export interface PosState {
  orders: PosOrderRecord[];
  discounts: ReadonlyMap<string, number>;
}

const discounts = new Map<string, number>();
let latest: PosOrderRecord[] = [];
let manualRefresh: (() => void) | null = null;

/** دکمهٔ تولبار صندوق */
export function refreshPosOrders(): void {
  manualRefresh?.();
}

/** فهرست زندهٔ سفارش‌های صندوق — هر ۱۵ ثانیه تازه می‌شود */
export function usePosOrdersLive(): PosState & { refresh: () => void } {
  const [state, setState] = useState<PosState & { refresh: () => void }>(() => ({
    orders: [],
    discounts,
    refresh: () => undefined,
  }));
  const alive = useRef(true);
  const load = useCallback(() => {
    trpcClient.aram.pos.list
      .query()
      .then((rows) => {
        if (!alive.current) return;
        latest = rows as unknown as PosOrderRecord[];
        setState({ orders: latest, discounts, refresh: load });
      })
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    alive.current = true;
    manualRefresh = load;
    load();
    const id = setInterval(load, 15_000);
    return () => {
      alive.current = false;
      if (manualRefresh === load) manualRefresh = null;
      clearInterval(id);
    };
  }, [load]);
  return state;
}

export interface DiscountPreview {
  newSubtotal: number;
  newTax: number;
  newTotal: number;
}

/** پیش‌نمایش ریاضی تخفیف — همان قرارداد قبلی؛ null یعنی نامعتبر */
export function previewDiscount(orderId: string, amount: number): DiscountPreview | null {
  const order = latest.find((o) => o.id === orderId);
  if (order === undefined) return null;
  const newSubtotal = order.subtotal - Math.round(amount);
  if (newSubtotal < 0) return null;
  const newTax = Math.round(newSubtotal * 0.09);
  const newTotal = newSubtotal + newTax;
  return { newSubtotal, newTax, newTotal };
}

export async function markPaid(orderId: string, settlement: string, rrn?: string): Promise<void> {
  const method = settlement === 'cash' ? 'cash' : 'terminal';
  await trpcClient.aram.pos.markPaid.mutate({ orderId, method, rrn });
}

export async function applyManualDiscount(orderId: string, amount: number): Promise<void> {
  await trpcClient.aram.pos.discount.mutate({ orderId, amount });
  discounts.set(orderId, Math.round(amount));
}

export async function finalizeOrder(orderId: string): Promise<void> {
  await trpcClient.aram.pos.finalize.mutate({ orderId });
}
