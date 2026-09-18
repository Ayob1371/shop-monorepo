import type { ReactNode } from 'react';
import { cx } from '@ui';
import styles from './LoginScene.module.css';

export interface LoginSceneProps {
  children: ReactNode;
  /** Optional corner slot (e.g. the language toggle) — pinned to a PHYSICAL
   *  corner so it never moves when the document direction flips. */
  toolbar?: ReactNode;
}

/**
 * Full-viewport living shell: three depth layers of glossy orbs (sharp /
 * dim / haze), a breathing glass halo, and the glass card on top.
 * Purely presentational — every panel state renders inside the card.
 */
export function LoginScene({ children, toolbar }: LoginSceneProps) {
  return (
    <div className={styles.scene}>
      {toolbar != null && <div className={styles.toolbar}>{toolbar}</div>}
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
      <div className={styles.card}>{children}</div>
    </div>
  );
}
