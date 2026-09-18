'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Spinner } from '@ui';
import { logout as logoutAction, useSession } from '../hooks/useSession';
import { LOGIN_COPY } from '../lib/copy';
import { useLocale } from '../lib/useLocale';
import { LoginScene } from './LoginScene';
import { LoginForm } from './LoginForm';
import { SessionCard } from './SessionCard';

export interface AuthPanelProps {
  /** Where to navigate right after a successful login — NOT on re-visits,
   *  so returning to this panel while authenticated shows the session card. */
  redirectAfterLogin?: string;
}

/** The module's single public component: renders the right state —
 *  spinner while checking, login form for guests, session card otherwise.
 *  All states live inside the same living glass scene. */
export function AuthPanel({ redirectAfterLogin }: AuthPanelProps) {
  const session = useSession();
  const { locale } = useLocale();
  const copy = LOGIN_COPY[locale];
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout(): Promise<void> {
    setIsLoggingOut(true);
    try {
      await logoutAction();
    } finally {
      setIsLoggingOut(false);
    }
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
      <LoginForm
        onSuccess={() => {
          if (redirectAfterLogin !== undefined) router.replace(redirectAfterLogin);
        }}
      />
    );
  } else {
    content = (
      <SessionCard
        user={session.user}
        copy={copy}
        isLoggingOut={isLoggingOut}
        onLogout={() => {
          void handleLogout();
        }}
      />
    );
  }

  return <LoginScene>{content}</LoginScene>;
}
