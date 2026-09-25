'use client';

import { useEffect, useState } from 'react';
import { Check, Minus, Plus, Users, X } from 'lucide-react';
import { getShopConfig } from '@contracts';
import { cx, formatNumber, formatPrice, type Lang } from '@ui';
import { DINE_IN_TABLES, createHold, untilForSlot } from '@dinein';
import { TIME_SLOTS, type BedView } from '../data/beds';
import type { ReserveStrings } from '../lib/i18n';
import { BedArt } from './BedCard';
import styles from './reserve.module.css';

interface BedSheetProps {
  bed: BedView;
  t: ReserveStrings;
  lang: Lang;
  zoneLabel: string;
  onClose: () => void;
}

/**
 * Glass booking sheet — now a REAL reservation: contact info, the
 * stay question, and a hold created through the dine-in registry
 * (source: online-reservation). The deposit (shop-configurable) is
 * asked only for stays beyond the first hour and is mock-marked
 * «pay at arrival» — backend-v2 owns the real charge. bed.id IS the
 * canonical refId since the registry alignment.
 */
export function BedSheet({ bed, t, lang, zoneLabel, onClose }: BedSheetProps) {
  const [slot, setSlot] = useState<string>(TIME_SLOTS[0]);
  const [guests, setGuests] = useState(2);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [stayingLong, setStayingLong] = useState<boolean | null>(null);
  const [depositAmount, setDepositAmount] = useState(0);
  const [untilISO, setUntilISO] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const name = lang === 'fa' ? bed.nameFa : bed.nameEn;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const contactValid = guestName.trim() !== '' && guestPhone.trim() !== '';
  const canConfirm = contactValid && stayingLong !== null;

  function confirmReservation(): void {
    const tableRef = DINE_IN_TABLES.find((table) => table.refId === bed.id);
    if (tableRef === undefined || canConfirm === false) return;
    const until = untilForSlot(slot);
    createHold({
      tableRef,
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
      untilISO: until,
      depositAmount: stayingLong === true ? getShopConfig().depositAmount : 0,
      depositSettled: false,
      source: 'online-reservation',
    });
    setDepositAmount(stayingLong === true ? getShopConfig().depositAmount : 0);
    setUntilISO(until);
    setConfirmed(true);
  }

  const untilTime = confirmed ? new Date(untilISO).toTimeString().slice(0, 5) : '';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label={t.close}
        onClick={onClose}
        className={cx('absolute inset-0 bg-ink/40', styles.fadeIn)}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={name}
        className={cx(
          'relative w-full max-w-md rounded-t-3xl sm:rounded-3xl border-t border-line bg-card/95 p-5 pb-8 backdrop-blur-xl',
          styles.sheetIn,
        )}
      >
        <span aria-hidden className="mx-auto mb-4 block h-1 w-10 rounded-full bg-line" />
        <button
          type="button"
          aria-label={t.close}
          onClick={onClose}
          className="absolute end-4 top-4 grid size-8 place-items-center rounded-full border border-line bg-surface text-ink-muted transition-transform active:scale-90"
        >
          <X size={16} aria-hidden />
        </button>

        {confirmed ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand">
              <Check size={28} aria-hidden />
            </span>
            <h3 className="text-lg font-bold text-ink">{t.successTitle}</h3>
            <p className="text-sm text-ink">
              {name} · <span dir="ltr">{slot}</span> ·{' '}
              <span dir="ltr">{formatNumber(guests, 'en-US')}</span> {t.guestsUnit}
            </p>
            <p className="text-sm font-semibold text-ink" dir="auto">
              {t.holdUntilNote(untilTime)}
            </p>
            {depositAmount > 0 && (
              <p className="rounded-2xl bg-brand-soft px-3 py-2 text-xs font-semibold text-brand" dir="auto">
                {t.depositLabel}: {t.depositNote(formatPrice(depositAmount))}
              </p>
            )}
            <p className="text-xs text-ink-muted">{t.successNote}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 h-10 w-full rounded-2xl border border-line bg-surface text-sm font-bold text-ink"
            >
              {t.close}
            </button>
          </div>
        ) : (
          <>
            <div className="relative h-32 overflow-hidden rounded-2xl">
              <BedArt imageUrl={bed.imageUrl} />
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-ink">{name}</h3>
              <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] text-brand">
                {zoneLabel}
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
              <Users size={13} aria-hidden />
              <span dir="ltr">{formatNumber(bed.capacity, 'en-US')}</span> {t.capacityUnit}
            </p>

            <p className="mt-4 text-xs text-ink-muted">{t.slotsLabel}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {TIME_SLOTS.map((option) => (
                <button
                  key={option}
                  type="button"
                  dir="ltr"
                  aria-pressed={slot === option}
                  onClick={() => setSlot(option)}
                  className={cx(
                    'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-transform active:scale-95',
                    slot === option
                      ? 'border-brand bg-brand text-brand-contrast'
                      : 'border-line bg-surface text-ink',
                  )}
                >
                  {option}
                </button>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between rounded-2xl border border-line bg-surface px-3 py-2">
              <span className="text-xs text-ink-muted">{t.guestsLabel}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label={`− ${t.guestsLabel}`}
                  disabled={guests === 1}
                  onClick={() => setGuests((value) => Math.max(1, value - 1))}
                  className="grid size-8 place-items-center rounded-full border border-line bg-card text-ink transition-transform active:scale-90 disabled:opacity-40"
                >
                  <Minus size={14} aria-hidden />
                </button>
                <span dir="ltr" className="w-6 text-center text-sm font-bold text-ink">
                  {formatNumber(guests, 'en-US')}
                </span>
                <button
                  type="button"
                  aria-label={`+ ${t.guestsLabel}`}
                  disabled={guests === bed.capacity}
                  onClick={() => setGuests((value) => Math.min(bed.capacity, value + 1))}
                  className="grid size-8 place-items-center rounded-full bg-brand text-brand-contrast transition-transform active:scale-90 disabled:opacity-40"
                >
                  <Plus size={14} aria-hidden />
                </button>
              </div>
            </div>

            <p className="mt-4 text-xs text-ink-muted">{t.guestNameLabel}</p>
            <input
              className="mt-1 h-10 w-full rounded-2xl border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors focus:border-brand"
              autoComplete="off"
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
            />

            <p className="mt-3 text-xs text-ink-muted">{t.guestPhoneLabel}</p>
            <input
              className="mt-1 h-10 w-full rounded-2xl border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors focus:border-brand"
              inputMode="tel"
              dir="ltr"
              autoComplete="off"
              value={guestPhone}
              onChange={(event) => setGuestPhone(event.target.value)}
            />

            <p className="mt-4 text-xs text-ink-muted">{t.stayQuestion}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={stayingLong === true}
                onClick={() => setStayingLong(true)}
                className={cx(
                  'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-transform active:scale-95',
                  stayingLong === true
                    ? 'border-brand bg-brand text-brand-contrast'
                    : 'border-line bg-surface text-ink',
                )}
              >
                {t.yesLonger}
              </button>
              <button
                type="button"
                aria-pressed={stayingLong === false}
                onClick={() => setStayingLong(false)}
                className={cx(
                  'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-transform active:scale-95',
                  stayingLong === false
                    ? 'border-brand bg-brand text-brand-contrast'
                    : 'border-line bg-surface text-ink',
                )}
              >
                {t.noShort}
              </button>
            </div>

            {stayingLong === true && (
              <p className="mt-3 rounded-2xl bg-brand-soft px-3 py-2 text-xs font-semibold text-brand" dir="auto">
                {t.depositLabel}: {t.depositNote(formatPrice(getShopConfig().depositAmount))}
              </p>
            )}
            {!contactValid && (
              <p className="mt-2 text-[11px] text-ink-muted">{t.contactRequired}</p>
            )}

            <button
              type="button"
              disabled={!canConfirm}
              onClick={confirmReservation}
              className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98] disabled:opacity-40"
            >
              {t.confirm}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
