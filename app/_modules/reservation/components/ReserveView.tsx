'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Home as HomeIcon, Music4 } from 'lucide-react';
import { cx, formatNumber, LanguageToggle, useLang } from '@ui';
import { BEDS, ZONES, type BedView, type ZoneId } from '../data/beds';
import { getReserveStrings } from '../lib/i18n';
import { BedCard } from './BedCard';
import { BedSheet } from './BedSheet';
import styles from './reserve.module.css';

/**
 * Client root of the reservation scene: interactive floor plan (stage +
 * tappable beds), swipeable bed cards, glass booking sheet.
 */
export function ReserveView() {
  const { lang, dir } = useLang();
  const t = getReserveStrings(lang);
  const router = useRouter();
  const [selected, setSelected] = useState<BedView | null>(null);

  function zoneLabelOf(zoneId: ZoneId): string {
    const zone = ZONES.find((candidate) => candidate.id === zoneId);
    if (zone === undefined) return '';
    return lang === 'fa' ? zone.fa : zone.en;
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

        <main className="mx-auto w-full max-w-md px-4 pb-10">
          <div className="py-5 text-center">
            <p className="text-lg font-bold text-ink">{t.title}</p>
            <p className="mt-1 text-xs text-ink-muted">{t.subtitle}</p>
          </div>

          <h2 className="mb-2 text-sm font-semibold text-ink">{t.floorPlan}</h2>
          <div className="relative h-48 rounded-3xl border border-line bg-card shadow-sm">
            <div className="absolute left-1/2 top-3 flex h-9 w-2/5 -translate-x-1/2 items-center justify-center gap-1.5 rounded-xl bg-brand-soft text-brand">
              <Music4 size={14} aria-hidden />
              <span className="text-[11px] font-semibold">{t.stage}</span>
            </div>

            {BEDS.map((bed) => (
              <button
                key={bed.id}
                type="button"
                aria-label={`${lang === 'fa' ? bed.nameFa : bed.nameEn} · ${zoneLabelOf(bed.zone)} · ${bed.capacity} ${t.capacityUnit}`}
                onClick={() => setSelected(bed)}
                style={{ left: `${bed.x}%`, top: `${bed.y}%` }}
                className={cx(
                  'absolute grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border text-xs font-bold transition-transform active:scale-90',
                  selected?.id === bed.id
                    ? 'border-brand bg-brand text-brand-contrast shadow-lg'
                    : 'border-line bg-card text-ink',
                )}
              >
                <span dir="ltr">{formatNumber(bed.capacity, 'en-US')}</span>
              </button>
            ))}
          </div>

          <h2 className="mb-2 mt-6 text-sm font-semibold text-ink">{t.beds}</h2>
          <ul className={cx('-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1', styles.noScrollbar)}>
            {BEDS.map((bed) => (
              <li key={bed.id} className="w-44 shrink-0 snap-start">
                <BedCard
                  bed={bed}
                  t={t}
                  lang={lang}
                  zoneLabel={zoneLabelOf(bed.zone)}
                  onSelect={() => setSelected(bed)}
                />
              </li>
            ))}
          </ul>
        </main>
      </div>

      {selected !== null && (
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
