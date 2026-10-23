import { Users } from 'lucide-react';
import { formatNumber, type Lang } from '@ui';
import type { SpaceView } from '../data/spaces';
import type { ReserveStrings } from '../lib/i18n';

interface SpaceCardProps {
  space: SpaceView;
  t: ReserveStrings;
  lang: Lang;
  courtyardLabel: string;
  onSelect: () => void;
  /** Present → the card greys out: this surface is held until then. */
  reservedUntil?: string;
}

function SpacePhoto({ space }: { space: SpaceView }) {
  const cover = space.photos[0];
  if (cover !== undefined) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" />;
  }
  return <div aria-hidden className="h-full w-full bg-surface-2" />;
}

export function SpaceCard({ space, t, lang, courtyardLabel, onSelect, reservedUntil }: SpaceCardProps) {
  const name = lang === 'fa' ? space.nameFa : space.nameEn;
  const reserved = reservedUntil !== undefined;

  return (
    <article
      className={
        'flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm' +
        (reserved ? ' opacity-60' : '')
      }
    >
      <button
        type="button"
        aria-label={name}
        onClick={onSelect}
        disabled={reserved}
        className="relative block h-24 w-full transition-transform active:scale-[0.98]"
      >
        <SpacePhoto space={space} />
        <span className="absolute start-2 top-2 rounded-full bg-ink/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
          {courtyardLabel}
        </span>
        {reserved && (
          <span className="absolute inset-0 grid place-items-center bg-ink/35 text-xs font-bold text-white" dir="auto">
            {t.reservedBadge} · {t.reservedUntil(reservedUntil ?? '')}
          </span>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="flex items-center justify-between gap-1">
          <h3 className="truncate text-sm font-bold text-ink">{name}</h3>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand">
            <Users size={10} aria-hidden />
            <span dir="ltr">{formatNumber(space.capacity, 'en-US')}</span>
          </span>
        </div>
        <p className="line-clamp-2 text-[11px] leading-5 text-ink-muted">
          {lang === 'fa' ? space.descFa : space.descEn}
        </p>
        <button
          type="button"
          onClick={onSelect}
          disabled={reserved}
          className="mt-auto h-8 w-full rounded-xl border border-line bg-surface text-xs font-bold text-ink transition-transform active:scale-95 disabled:opacity-50"
        >
          {lang === 'fa' ? 'دیدن عکس‌ها و رزرو' : 'Photos & reserve'}
        </button>
      </div>
    </article>
  );
}
