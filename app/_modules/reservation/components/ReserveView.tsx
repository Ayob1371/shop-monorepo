'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Home as HomeIcon, Music4 } from 'lucide-react';
import { cx, formatNumber, LanguageToggle, useLang } from '@ui';
import {
  seedDemoHolds,
  subscribeHolds,
  getHoldsState,
  getServerHoldsState,
} from '@dinein';
import { BEDS, ZONES, type BedView, type ZoneId } from '../data/beds';
import { getReserveStrings } from '../lib/i18n';
import { BedCard } from './BedCard';
import { BedSheet } from './BedSheet';
import styles from './reserve.module.css';

/** Reservation scene — mobile: plan above swipeable beds.
 *  Desktop (≥1024px): plan and bed grid side by side.
 *  Hold-aware: a bed with an unexpired hold renders greyed and
 *  non-selectable (both on the floor plan and in the card list) —
 *  the guest sees «reserved until HH:MM» before even tapping. */
export function ReserveView() {
  const { lang, dir } = useLang();
  const t = getReserveStrings(lang);
  const router = useRouter();
  const [selected, setSelected] = useState<BedView | null>(null);
  const holds = useSyncExternalStore(subscribeHolds, getHoldsState, getServerHoldsState);

  useEffect(() => {
    seedDemoHolds();
  }, []);

  function zoneLabelOf(zoneId: ZoneId): string {
    const zone = ZONES.find((candidate) => candidate.id === zoneId);
    if (zone === undefined) return '';
    return lang === 'fa' ? zone.fa : zone.en;
  }

  function reservedUntilOf(bedId: string): string | undefined {
    const hold = holds.holds.find(
      (candidate) =>
        candidate.tableRef.refId === bedId &&
        new Date(candidate.untilISO).getTime() > Date.now(),
    );
    if (hold === undefined) return undefined;
    return new Date(hold.untilISO).toTimeString().slice(0, 5);
  }

  return (
    <div dir={dir} className="relative min-h-dvh overflow-x-clip bg-surface text-ink">
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#e8f6ff] via-white to-white" />

      <div className="relative z-10">
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-line bg-surface/80 px-4 backdrop-blur-md">
          <button
            type="button"
            aria-label={t.backHome}
            onClick={() => router.push('/')}
            className="grid size-9 place-items-center rounded-full border border-line bg-card text-ink transition-transform active:scale-90"
          >
            <HomeIcon size={16} aria-hidden />
          </button>
          <p className="text-sm font-bold text-ink">{t.title}</p>
          <LanguageToggle />
        </header>

        <main className="mx-auto w-full max-w-md px-4 pb-10 lg:max-w-5xl">
          <div className="py-5 text-center">
            <p className="text-lg font-bold text-ink lg:text-2xl">{t.title}</p>
            <p className="mt-1 text-xs text-ink-muted">{t.subtitle}</p>
          </div>

          <div className="lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-8">
            <section>
              <h2 className="mb-2 text-sm font-semibold text-ink">{t.floorPlan}</h2>
              <div className="relative h-48 rounded-3xl border border-line bg-card shadow-sm lg:h-80">
                <div className="absolute left-1/2 top-3 flex h-9 w-2/5 -translate-x-1/2 items-center justify-center gap-1.5 rounded-xl bg-brand-soft text-brand">
                  <Music4 size={14} aria-hidden />
                  <span className="text-[11px] font-semibold">{t.stage}</span>
                </div>

                {BEDS.map((bed) => {
                  const reservedUntil = reservedUntilOf(bed.id);
                  return (
                    <button
                      key={bed.id}
                      type="button"
                      aria-label={`${lang === 'fa' ? bed.nameFa : bed.nameEn} · ${zoneLabelOf(bed.zone)} · ${bed.capacity} ${t.capacityUnit}${reservedUntil !== undefined ? ` · ${t.reservedBadge}` : ''}`}
                      disabled={reservedUntil !== undefined}
                      onClick={() => setSelected(bed)}
                      style={{ left: `${bed.x}%`, top: `${bed.y}%` }}
                      className={cx(
                        'absolute grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border text-xs font-bold transition-transform active:scale-90',
                        reservedUntil !== undefined
                          ? 'border-line bg-ink/10 text-ink-muted'
                          : selected?.id === bed.id
                            ? 'border-brand bg-brand text-brand-contrast shadow-lg'
                            : 'border-line bg-card text-ink',
                      )}
                    >
                      <span dir="ltr">{formatNumber(bed.capacity, 'en-US')}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="mt-6 lg:mt-0">
              <h2 className="mb-2 text-sm font-semibold text-ink">{t.beds}</h2>
              <ul className={cx(
                '-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1',
                'lg:mx-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:overflow-visible lg:px-0',
                styles.noScrollbar,
              )}>
                {BEDS.map((bed) => (
                  <li key={bed.id} className="w-44 shrink-0 snap-start lg:w-auto">
                    <BedCard
                      bed={bed}
                      t={t}
                      lang={lang}
                      zoneLabel={zoneLabelOf(bed.zone)}
                      reservedUntil={reservedUntilOf(bed.id)}
                      onSelect={() => setSelected(bed)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </main>
      </div>

      {selected !== null && reservedUntilOf(selected.id) === undefined && (
        <BedSheet
          bed={selected}
          t={t}
          lang={lang}
          zoneLabel={zoneLabelOf(selected.zone)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
