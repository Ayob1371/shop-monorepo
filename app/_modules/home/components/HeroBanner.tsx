'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { trpcClient } from '@api';
import { useLang } from '@ui';
import { getHomeStrings } from '../lib/i18n';
import styles from './home.module.css';

type HeroState = { url: string; w: number; h: number; updatedAt: string | null };

const HERO_FALLBACK: HeroState = { url: '/menu/courtyard-dusk.png', w: 0, h: 0, updatedAt: null };

/**
 * بنر سینمایی صفحه اول — full-bleed image banner pinned to the TOP of the
 * home scene (was buried above the footer). The manager uploads any photo
 * from the admin desk; sizes are auto-detected at upload and the banner
 * self-adjusts (object-cover + responsive aspect-ratio), so no photo ever
 * needs manual cropping. Cache-busted via updatedAt.
 */
export function HeroBanner() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);
  const [hero, setHero] = useState<HeroState>(HERO_FALLBACK);

  useEffect(() => {
    let alive = true;
    trpcClient.aram.media.hero
      .query()
      .then((state) => {
        if (alive && state !== null && typeof state.url === 'string' && state.url.length > 0) {
          setHero(state as HeroState);
        }
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);

  return (
    <figure
      className={styles.hero}
      data-hero-w={hero.w > 0 ? 'known' : 'auto'}
      aria-label={t.courtyard.alt}
    >
      <div className={styles.heroFrame}>
        <Image
          key={hero.url}
          src={hero.url}
          alt={t.courtyard.alt}
          fill
          priority
          fetchPriority="high"
          sizes="100vw"
          className={styles.heroImg}
        />
        {/* پرده سینمایی — gradient letterbox top/bottom + vignette */}
        <div aria-hidden className={styles.heroShade} />
        <div aria-hidden className={styles.heroLetterbox} />
        <figcaption className={styles.heroCaption}>
          <span className={styles.heroKicker}>{t.shopName}</span>
          <span className={styles.heroTitle}>{t.courtyard.title}</span>
          <span className={styles.heroSub}>{t.courtyard.sub}</span>
        </figcaption>
      </div>
    </figure>
  );
}
