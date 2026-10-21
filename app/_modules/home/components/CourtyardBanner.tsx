'use client';

import Image from 'next/image';
import { useLang } from '@ui';
import { getHomeStrings } from '../lib/i18n';

/**
 * Ambience card — the real courtyard photo with a soft caption.
 * Mobile: full-width above the footer. Desktop: lives in the sticky rail.
 * v2: imageUrl moves to admin content (siteContent contract).
 */
export function CourtyardBanner() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);

  return (
    <figure className="relative h-40 overflow-hidden rounded-3xl border border-line shadow-sm lg:h-44">
      <Image
        src="/menu/courtyard-dusk.png"
        alt={t.courtyard.alt}
        fill
        sizes="(max-width: 1024px) 100vw, 340px"
        className="object-cover"
      />
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-t from-ink/60 via-ink/10 to-transparent"
      />
      <figcaption className="absolute inset-x-0 bottom-0 p-4">
        <p className="text-sm font-bold text-white drop-shadow-sm">{t.courtyard.title}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-white/85">{t.courtyard.sub}</p>
      </figcaption>
    </figure>
  );
}
