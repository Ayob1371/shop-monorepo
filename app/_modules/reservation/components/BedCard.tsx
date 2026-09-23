import { formatNumber, type Lang } from '@ui';
import type { BedView } from '../data/beds';
import type { ReserveStrings } from '../lib/i18n';

/** Layered CSS art standing in for real photos (v2 admin-provided). */
export function BedArt({ imageUrl }: { imageUrl?: string }) {
  if (imageUrl !== undefined) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" className="h-full w-full rounded-xl object-cover" />;
  }
  return (
    <div aria-hidden className="relative h-full w-full overflow-hidden rounded-xl bg-surface-2">
      <div className="absolute inset-x-3 top-2.5 h-2.5 rounded-full bg-brand/30" />
      <div className="absolute inset-x-2 top-6 h-9 rounded-lg border border-line bg-card shadow-sm" />
      <div className="absolute start-3 top-7 h-3.5 w-7 rounded-md bg-brand-soft" />
      <div className="absolute start-11 top-7 h-3.5 w-7 rounded-md bg-brand-soft" />
      <div className="absolute inset-x-2 bottom-1.5 h-2 rounded-full bg-line/60" />
    </div>
  );
}

interface BedCardProps {
  bed: BedView;
  t: ReserveStrings;
  lang: Lang;
  zoneLabel: string;
  onSelect: () => void;
  /** Present → the card greys out: this surface is held until then. */
  reservedUntil?: string;
}

export function BedCard({ bed, t, lang, zoneLabel, onSelect, reservedUntil }: BedCardProps) {
  const name = lang === 'fa' ? bed.nameFa : bed.nameEn;
  const reserved = reservedUntil !== undefined;

  return (
    <article className={"flex h-full flex-col gap-2 rounded-2xl border border-line bg-card p-3 shadow-sm" + (reserved ? " opacity-60" : "")}>
      <button
        type="button"
        aria-label={name}
        onClick={onSelect}
        className="h-20 w-full transition-transform active:scale-95" disabled={reserved}
      >
        <BedArt imageUrl={reserved ? undefined : bed.imageUrl} />
      </button>
      <div className="flex items-center justify-between gap-1">
        <h3 className="truncate text-sm font-medium text-ink">{name}</h3>
        <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] text-brand">
          {zoneLabel}
        </span>
        {reserved && (
          <span className="shrink-0 rounded-full bg-ink/10 px-2 py-0.5 text-[10px] font-bold text-ink-muted" dir="auto">
            {t.reservedBadge} · {t.reservedUntil(reservedUntil ?? '')}
          </span>
        )}
      </div>
      <p className="text-[11px] text-ink-muted">
        <span dir="ltr">{formatNumber(bed.capacity, 'en-US')}</span> {t.capacityUnit}
      </p>
    </article>
  );
}
