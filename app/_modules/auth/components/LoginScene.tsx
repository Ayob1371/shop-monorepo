import type { ReactNode } from 'react';
import styles from './LoginScene.module.css';

interface LoginSceneProps {
  children: ReactNode;
}

/**
 * Full-viewport decorative shell for the login experience:
 * floating orbs behind a glass card. Purely presentational —
 * every panel state (checking / form / session) renders inside the card.
 */
export function LoginScene({ children }: LoginSceneProps) {
  return (
    <div className={styles.scene}>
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
