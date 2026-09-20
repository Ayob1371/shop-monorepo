'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Music4, Sparkles } from 'lucide-react';
import { useLang } from '@ui';
import { getEventPhase } from '../lib/countdown';
import { getDemoLiveEvent } from '../data/siteContent';
import { getHomeStrings } from '../lib/i18n';
import styles from './home.module.css';

const EVENT = getDemoLiveEvent();

/** Self-updating promo banner: countdown → LIVE → auto-next-week (demo). */
export function LiveMusicBanner() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);
  const router = useRouter();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const tick = (): void => setNow(new Date());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  if (now === null) {
    // First paint (and SSR): neutral skeleton — device clock is client-only.
    return <div aria-hidden className={styles.bannerSkeleton} />;
  }

  const phase = getEventPhase(now, new Date(EVENT.startISO), new Date(EVENT.endISO));
  if (phase.kind === 'done') return null;

  const title = lang === 'fa' ? EVENT.titleFa : EVENT.titleEn;
  const artist = lang === 'fa' ? EVENT.artistFa : EVENT.artistEn;

  return (
    <section className="relative mt-5 overflow-hidden rounded-3xl border border-line bg-card p-4 shadow-sm">
      {EVENT.imageUrl !== undefined && (
        // Poster placeholder path — next/image lands with the image melt (v2).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={EVENT.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
      )}
      <div aria-hidden className={styles.adScene} />
      <Music4 aria-hidden size={96} strokeWidth={0.8} className="absolute -bottom-4 -start-4 text-brand/15" />

      <div className="relative">
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-brand">
          <Sparkles size={13} aria-hidden />
          {t.music.kicker}
        </p>
        <h3 className="mt-1 text-lg font-bold text-ink">{title}</h3>
        <p className="text-xs text-ink-muted">{artist}</p>

        {phase.kind === 'live' ? (
          <p className="mt-3 flex w-fit items-center gap-2 rounded-full border border-line bg-card/70 px-3 py-1.5 text-xs font-bold text-ink backdrop-blur-sm">
            <span aria-hidden className={`size-2 rounded-full bg-success ${styles.dotPulse}`} />
            {t.music.liveNow}
          </p>
        ) : (
          <div dir="ltr" className="mt-3 grid grid-cols-4 gap-2">
            {(
              [
                ['days', phase.parts.days],
                ['hours', phase.parts.hours],
                ['minutes', phase.parts.minutes],
                ['seconds', phase.parts.seconds],
              ] as const
            ).map(([unit, value]) => (
              <div key={unit} className="rounded-xl border border-line bg-card/70 py-2 text-center backdrop-blur-sm">
                <p dir="ltr" className="text-lg font-bold text-ink">
                  {String(value).padStart(2, '0')}
                </p>
                <p className="text-[10px] text-ink-muted">{t.music[unit]}</p>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => router.push('/reserve')}
          className="relative mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-sm font-bold text-brand-contrast transition-transform active:scale-[0.98]"
        >
          <Music4 size={16} aria-hidden />
          {t.music.cta}
        </button>
      </div>
    </section>
  );
}
