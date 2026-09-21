'use client';

/**
 * Dine-in context store — reads ?table=<refId> from the URL once per
 * session, persists it in sessionStorage. NOT localStorage on purpose:
 * when the guest closes the tab, the session dies and the table context
 * dies with it — a wrong table can never leak to the next party.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type { TableRefContract } from '@contracts';

const STORAGE_KEY = 'shop_table_context';
const listeners = new Set<() => void>();
const EMPTY: TableRefContract | null = null;

let current: TableRefContract | null = EMPTY;
let hydrated = false;

function setState(next: TableRefContract | null): void {
  current = next;
  try {
    if (next === null) window.sessionStorage.removeItem(STORAGE_KEY);
    else window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode — context stays in-memory for this page only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): TableRefContract | null {
  return current;
}

/** Derives a friendly label from the ref, e.g. "bed-3" → «تخت ۳». */
function labelFromRef(refId: string): string {
  const match = /^bed-(\d+)$/.exec(refId);
  if (match !== null) return `تخت ${Number(match[1])}`;
  const cabin = /^cabin-(\d+)$/.exec(refId);
  if (cabin !== null) return `کلبه ${Number(cabin[1])}`;
  return refId;
}

function bootstrap(): void {
  if (hydrated) return;
  hydrated = true;

  // 1) Restore a context stored earlier in this session.
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === 'object' && parsed !== null &&
        (parsed as { kind?: unknown }).kind === 'bed' || (parsed as { kind?: unknown }).kind === 'cabin'
      ) {
        const candidate = parsed as unknown as TableRefContract;
        if (typeof candidate.refId === 'string' && typeof candidate.displayName === 'string') {
          current = candidate;
          return;
        }
      }
    }
  } catch {
    // fall through to URL
  }

  // 2) Fresh QR visit: ?table=bed-3
  const table = new URLSearchParams(window.location.search).get('table');
  if (table !== null && /^[a-z0-9-]{1,40}$/i.test(table)) {
    const kind = table.startsWith('cabin') ? 'cabin' : 'bed';
    setState({ kind, refId: table, displayName: labelFromRef(table) });
  }
}

export function clearTableContext(): void {
  setState(EMPTY);
}

export function useTableContext(): {
  table: TableRefContract | null;
  clearTableContext: () => void;
} {
  useEffect(() => {
    bootstrap();
  }, []);

  return {
    table: useSyncExternalStore(subscribe, getSnapshot, () => EMPTY),
    clearTableContext,
  };
}
