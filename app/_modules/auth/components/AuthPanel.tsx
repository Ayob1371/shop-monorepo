'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { cx, LanguageToggle, Spinner, useLang } from '@ui';
import { logout as logoutAction, useSession } from '../hooks/useSession';
import { roleLanding } from '../data/roleLanding';
import { getAuthStrings } from '../i18n';
import { LoginScene } from './LoginScene';
import { LoginForm } from './LoginForm';
import { RegisterForm } from './RegisterForm';
import { SessionCard } from './SessionCard';
import styles from './LoginForm.module.css';

export interface AuthPanelProps {
  /** Where to navigate right after a successful login — NOT on re-visits. */
  redirectAfterLogin?: string;
}

/**
 * The module's single public component: spinner while checking, login/
 * register tabs for guests, session card otherwise — inside the
 * sea-breeze scene. Each role lands on its own surface automatically.
 */
export function AuthPanel({ redirectAfterLogin }: AuthPanelProps) {
  const session = useSession();
  const { lang } = useLang();
  const t = getAuthStrings(lang);
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [tab, setTab] = useState<'login' | 'register'>('login');

  async function handleLogout(): Promise<void> {
    setIsLoggingOut(true);
    try {
      await logoutAction();
    } finally {
      setIsLoggingOut(false);
    }
  }

  function landByRole(role: string): void {
    router.replace(redirectAfterLogin ?? roleLanding(role));
  }

  let content;
  if (session.status === 'checking') {
    content = (
      <div className="flex justify-center py-8">
        <Spinner size="lg" />
      </div>
    );
  } else if (session.status === 'guest') {
    content = (
      <div>
        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            className={cx(styles.tab, tab === 'login' && styles.tabActive)}
            onClick={() => setTab('login')}
          >
            {t.tabs.login}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'register'}
            className={cx(styles.tab, tab === 'register' && styles.tabActive)}
            onClick={() => setTab('register')}
          >
            {t.tabs.register}
          </button>
        </div>
        {tab === 'login' ? (
          <LoginForm onSuccess={(user) => landByRole(user.role)} />
        ) : (
          <RegisterForm onSuccess={(user) => landByRole(user.role)} />
        )}
      </div>
    );
  } else {
    content = (
      <SessionCard
        user={session.user}
        isLoggingOut={isLoggingOut}
        onLogout={() => {
          void handleLogout();
        }}
      />
    );
  }

  return <LoginScene toolbar={<LanguageToggle />}>{content}</LoginScene>;
}
