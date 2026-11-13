'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { trpcClient } from '@api';
import type { KitchenTicket } from '../data/tickets';

/**
 * برد زندهٔ آشپزخانه از سرور واقعی (aram.kitchen.board) — هر ۱۰ ثانیه و
 * پس از هر اکشن تازه می‌شود. تا رسیدن پاس اول بورد خالی است (SSR امن؛
 * بدون دادهٔ ماکت — سفارش‌ها منبع حقیقت بک‌اند هستند).
 */
let lastRows: KitchenTicket[] = [];
let manualRefresh: (() => void) | null = null;

/** دکمهٔ تازه‌سازی تولبار به این می‌رسد */
export function refreshBoard(): void {
  manualRefresh?.();
}

export function useKitchenTickets(): { tickets: KitchenTicket[]; refresh: () => void } {
  const [tickets, setTickets] = useState<KitchenTicket[]>(lastRows);
  const alive = useRef(true);
  const load = useCallback(() => {
    trpcClient.aram.kitchen.board
      .query()
      .then((rows) => {
        if (!alive.current) return;
        lastRows = rows as unknown as KitchenTicket[];
        setTickets(lastRows);
      })
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    alive.current = true;
    manualRefresh = load;
    load();
    const id = setInterval(load, 10_000);
    return () => {
      alive.current = false;
      if (manualRefresh === load) manualRefresh = null;
      clearInterval(id);
    };
  }, [load]);
  return { tickets, refresh: load };
}

/** گذار مرحله‌ای روی سفارش واقعی: PENDING→PREPARING، سپس READY */
export async function advanceTicketApi(id: string): Promise<void> {
  const cur = lastRows.find((t) => t.id === id);
  const to = cur?.status === 'PENDING' ? 'PREPARING' : 'READY';
  await trpcClient.aram.kitchen.advance.mutate({ orderId: id, to });
}

export async function cancelTicketApi(id: string): Promise<void> {
  await trpcClient.aram.kitchen.cancel.mutate({ orderId: id });
}
