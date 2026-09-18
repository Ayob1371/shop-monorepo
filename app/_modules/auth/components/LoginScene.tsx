import type { ReactNode } from 'react';
import styles from './LoginScene.module.css';

export interface LoginSceneProps {
  children: ReactNode;
  /** Optional corner slot (e.g. the language toggle), pinned to the
   *  inline-start edge of the scene. */
  toolbar?: ReactNode;
}

/**
 * Full-viewport decorative shell for the login experience:
 * floating orbs behind a glass card. Purely presentational —
 * every panel state (checking / form / session) renders inside the card.
 */
export function LoginScene({ children, toolbar }: LoginSceneProps) {
  return (
    <div className={styles.scene}>
      {toolbar != null && <div className={styles.toolbar}>{toolbar}</div>}
      <div className={styles.background} aria-hidden>
        <div className={`${styles.ball} ${styles.ball1}`} />
        <div className={`${styles.ball} ${styles.ball2}`} />
        <div className={`${styles.ball} ${styles.ball3}`} />
        <div className={`${styles.ball} ${styles.ball4}`} />
      </div>
      <div className={styles.card}>{children}</div>
    </div>
  );
}
