'use client';

import type { ReactNode } from 'react';
import { cx } from '@ui';
import { DesktopIntro } from './DesktopIntro';
import styles from './LoginScene.module.css';

interface LoginSceneProps {
  children: ReactNode;
  /** Corner slot (the language toggle) — physical top-right. */
  toolbar?: ReactNode;
}

/**
 * Full-viewport sea-breeze shell. Mobile: single glass card over glassy
 * orbs. Desktop (≥1024px): branding column + card, side by side.
 */
export function LoginScene({ children, toolbar }: LoginSceneProps) {
  return (
    <div className={styles.scene}>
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

      {toolbar != null && <div className={styles.toolbar}>{toolbar}</div>}

      <div className={styles.split}>
        <DesktopIntro
          shopName="رستوران آرام"
          tagline="طعم خانه، در قلب شهر"
        />
        <div className={cx(styles.card, styles.cardDesktop)}>{children}</div>
      </div>

      <div className={cx(styles.card, styles.cardMobile)}>{children}</div>
    </div>
  );
}
