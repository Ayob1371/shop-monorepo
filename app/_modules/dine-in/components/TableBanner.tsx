'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Utensils, X } from 'lucide-react';
import { formatPrice } from '@ui';
import {
  createHold,
  findActiveByRefId,
  getHoldsState,
  seedDemoHolds,
  untilForHours,
} from '../data/holds';
import { useTableContext } from '../hooks/useTableContext';

/**
 * Slim context banner under the header — only while dine-in is active.
 * v2 extension: «staying longer» opens a mini-sheet that books a
 * qr-extend hold (name + phone + hours) so the POS map and the
 * reservation page both show the table as reserved until the stated
 * hour — the exact flow the owner described. Strings stay inline fa
 * like the original banner; a dine-in i18n pass is queued for v2.
 */
export function TableBanner() {
  const { table, clearTableContext } = useTableContext();
  const [open, setOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [hours, setHours] = useState(1);
  const [doneUntil, setDoneUntil] = useState('');
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    seedDemoHolds();
  }, []);

  useEffect(() => {
    if (open) nameInputRef.current?.focus();
  }, [open]);

  if (table === null) return null;

  const existing = findActiveByRefId(getHoldsState(), table.refId);
  const valid = guestName.trim() !== '' && guestPhone.trim() !== '';

  function confirmExtend(): void {
    if (table === null || valid === false) return;
    if (existing !== undefined) return; // one active hold per table
    const until = untilForHours(hours);
    createHold({
      tableRef: table,
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
      untilISO: until,
      depositAmount: hours > 1 ? 100_000 : 0,
      depositSettled: false,
      source: 'qr-extend',
    });
    setDoneUntil(new Date(until).toTimeString().slice(0, 5));
    setOpen(false);
  }

  return (
    <div
      role="status"
      className="mx-auto mt-2 flex w-fit items-center gap-2 rounded-full border border-line bg-card/80 px-4 py-1.5 backdrop-blur-md"
    >
      <Utensils size={13} aria-hidden className="text-brand" />
      <span className="text-xs font-semibold text-ink">
        {table.displayName} · سفارش حضوری
      </span>
      {doneUntil !== '' ? (
        <span className="flex items-center gap-1 text-xs font-semibold text-brand">
          <Check size={12} aria-hidden />
          تمدید شد — تا ساعت <span dir="ltr">{doneUntil}</span>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand transition-transform active:scale-95"
        >
          بیشتر می‌مانم
        </button>
      )}
      <button
        type="button"
        aria-label="خروج از حالت حضوری"
        onClick={clearTableContext}
        className="grid size-5 place-items-center rounded-full text-ink-muted transition-transform active:scale-90"
      >
        <X size={12} aria-hidden />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <button
            type="button"
            aria-label="بستن"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-ink/40"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="تمدید اقامت"
            className="relative w-full max-w-sm rounded-t-3xl sm:rounded-3xl border-t border-line bg-card/95 p-5 pb-8 backdrop-blur-xl"
          >
            <h3 className="text-base font-bold text-ink">
              بیشتر می‌مانید؟ — {table.displayName}
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              تخت تا ساعت اعلامی برای شما رزرو می‌شود و صندوق مطلع می‌شود.
            </p>

            <p className="mt-3 text-xs text-ink-muted">نام</p>
            <input
              ref={nameInputRef}
              className="mt-1 h-10 w-full rounded-2xl border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors focus:border-brand"
              autoComplete="off"
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
            />
            <p className="mt-3 text-xs text-ink-muted">شماره تماس</p>
            <input
              className="mt-1 h-10 w-full rounded-2xl border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors focus:border-brand"
              inputMode="tel"
              dir="ltr"
              autoComplete="off"
              value={guestPhone}
              onChange={(event) => setGuestPhone(event.target.value)}
            />

            <p className="mt-3 text-xs text-ink-muted">چند ساعت دیگر؟</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[1, 2, 3, 4].map((option) => (
                <button
                  key={option}
                  type="button"
                  dir="ltr"
                  aria-pressed={hours === option}
                  onClick={() => setHours(option)}
                  className={
                    hours === option
                      ? 'rounded-full border border-brand bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-contrast'
                      : 'rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink'
                  }
                >
                  {option}h
                </button>
              ))}
            </div>
            {hours > 1 && (
              <p className="mt-3 rounded-2xl bg-brand-soft px-3 py-2 text-xs font-semibold text-brand">
                بیعانه: {formatPrice(100_000)} — پرداخت در محل
              </p>
            )}

            <button
              type="button"
              disabled={valid === false}
              onClick={confirmExtend}
              className="mt-4 flex h-11 w-full items-center justify-center rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98] disabled:opacity-40"
            >
              ثبت تمدید
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
