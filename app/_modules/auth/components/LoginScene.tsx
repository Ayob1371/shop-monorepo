'use client';

import type { ReactNode } from 'react';
import { cx } from '@ui';
import { useLocale } from '../lib/useLocale';
import { LocaleSwitch } from './LocaleSwitch';
import styles from './LoginScene.module.css';

interface LoginSceneProps {
  children: ReactNode;
}

/** Full-viewport living shell: three depth layers of glossy orbs, a breathing
 *  glass halo, and the locale switch pinned to the corner. Direction follows
 *  the active locale (fa → rtl, en → ltr). */
export function LoginScene({ children }: LoginSceneProps) {
  const { locale } = useLocale();

  return (
    <div dir={locale === 'fa' ? 'rtl' : 'ltr'} className={styles.scene}>
      <div className={styles.background} aria-hidden>
        <div className={cx(styles.ball, styles.ball1)} />
        <div className={cx(styles.ball, styles.ball2)} />
        <div className={cx(styles.ball, styles.ball3, styles.dim)} />
        <div className={cx(styles.ball, styles.ball4, styles.dim)} />
        <div className={cx(styles.ball, styles.ball5)} />
        <div className={cx(styles.ball, styles.ball6)} />
        <div className={cx(styles.ball, styles.ball7, styles.haze)} />
        <div className={cx(styles.ball, styles.ball8)} />
      </div>
      <div className={styles.halo} aria-hidden />
      <LocaleSwitch />
      <div className={styles.card}>{children}</div>
    </div>
  );
}
