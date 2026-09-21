'use client';

import { Utensils, X } from 'lucide-react';
import { useTableContext } from '../hooks/useTableContext';

/** Slim context banner under the header — only while dine-in is active. */
export function TableBanner() {
  const { table, clearTableContext } = useTableContext();
  if (table === null) return null;

  return (
    <div
      role="status"
      className="mx-auto mt-2 flex w-fit items-center gap-2 rounded-full border border-line bg-card/80 px-4 py-1.5 backdrop-blur-md"
    >
      <Utensils size={13} aria-hidden className="text-brand" />
      <span className="text-xs font-semibold text-ink">
        {table.displayName} · سفارش حضوری
      </span>
      <button
        type="button"
        aria-label="خروج از حالت حضوری"
        onClick={clearTableContext}
        className="grid size-5 place-items-center rounded-full text-ink-muted transition-transform active:scale-90"
      >
        <X size={12} aria-hidden />
      </button>
    </div>
  );
}
