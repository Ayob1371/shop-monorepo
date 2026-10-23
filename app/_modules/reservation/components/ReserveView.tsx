'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Home as HomeIcon } from 'lucide-react';
import { formatNumber, LanguageToggle, useLang } from '@ui';
import {
  seedDemoHolds,
  subscribeHolds,
  getHoldsState,
  getServerHoldsState,
} from '@dinein';
import { useSpaces } from '../data/useSpaces';
import type { SpaceView } from '../data/spaces';
import { getReserveStrings } from '../lib/i18n';
import { CourtyardMap } from './CourtyardMap';
import { SpaceCard } from './SpaceCard';
import { SpaceSheet } from './SpaceSheet';

/** Reservation scene — hero photo, the illustrated plan of the REAL
 *  grounds (main + upper courtyard), then the photo cards.
 *  Hold-aware: a held space greys out on the plan and in the cards —
 *  the guest sees «reserved until HH:MM» before even tapping. */
export function ReserveView() {
  const { lang, dir } = useLang();
  const t = getReserveStrings(lang);
  const router = useRouter();
  const spaces = useSpaces();
  const [selected, setSelected] = useState<SpaceView | null>(null);
  const holds = useSyncExternalStore(subscribeHolds, getHoldsState, getServerHoldsState);

  useEffect(() => {
    seedDemoHolds();
  }, []);

  function reservedUntilOf(refId: string): string | undefined {
    const hold = holds.holds.find(
      (candidate) =>
        candidate.tableRef.refId === refId &&
        new Date(candidate.untilISO).getTime() > Date.now(),
    );
    if (hold === undefined) return undefined;
    return new Date(hold.untilISO).toTimeString().slice(0, 5);
  }

  const heldIds = useMemo(() => {
    const map: Record<string, string> = {};
    for (const space of spaces) {
      const until = reservedUntilOf(space.id);
      if (until !== undefined) map[space.id] = until;
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holds, spaces]);

  function courtyardLabelOf(space: SpaceView): string {
    return space.courtyard === 'main' ? t.mainCourtyard : t.upperCourtyard;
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

        {/* ── هرو: عکس حیاط در غروب ── */}
        <div className="relative h-44 overflow-hidden lg:h-64">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/spaces/courtyard.png" alt="" className="h-full w-full object-cover" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5 text-center">
            <p className="text-lg font-bold text-white drop-shadow lg:text-2xl">{t.title}</p>
            <p className="mt-1 text-xs text-white/85">{t.subtitle}</p>
          </div>
        </div>

        <main className="mx-auto w-full max-w-md px-4 pb-12 lg:max-w-5xl">
          {/* ── نقشهٔ تصویری حیاط‌ها ── */}
          <section className="pt-5">
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-ink">{t.floorPlan}</h2>
              <p className="text-[10.5px] text-ink-muted">{t.mapHint}</p>
            </div>
            <CourtyardMap
              spaces={spaces}
              t={t}
              lang={lang}
              selectedId={selected?.id}
              heldIds={heldIds}
              onSelect={setSelected}
            />
          </section>

          {/* ── کارت‌های عکس‌دار ── */}
          <section className="pt-8">
            <h2 className="mb-3 text-sm font-semibold text-ink">{t.spacesTitle}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
              {spaces.map((space) => (
                <SpaceCard
                  key={space.id}
                  space={space}
                  t={t}
                  lang={lang}
                  courtyardLabel={courtyardLabelOf(space)}
                  reservedUntil={heldIds[space.id]}
                  onSelect={() => setSelected(space)}
                />
              ))}
            </div>
            <p className="mt-4 text-center text-[11px] text-ink-muted">
              <span dir="ltr">{formatNumber(spaces.length, 'en-US')}</span>{' '}
              {lang === 'fa' ? 'فضای آمادهٔ میزبانی' : 'spaces ready to host you'}
            </p>
          </section>
        </main>
      </div>

      {selected !== null && heldIds[selected.id] === undefined && (
        <SpaceSheet
          space={selected}
          t={t}
          lang={lang}
          courtyardLabel={courtyardLabelOf(selected)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
