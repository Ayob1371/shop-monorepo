'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LanguageToggle, Spinner, useLang } from '@ui';
import { logout as logoutAction, useSession } from '../hooks/useSession';
import { roleLanding } from '../data/roleLanding';
import { getAuthStrings } from '../i18n';
import { LoginScene } from './LoginScene';
import { LoginForm } from './LoginForm';
import { SessionCard } from './SessionCard';

export interface AuthPanelProps {
  /** Where to navigate right after a successful login — NOT on re-visits. */
  redirectAfterLogin?: string;
}

/** The module's single public component: spinner while checking, login form
 *  for guests, session card otherwise — inside the sea-breeze scene. */
export function AuthPanel({ redirectAfterLogin }: AuthPanelProps) {
  const session = useSession();
  const { lang } = useLang();
  const t = getAuthStrings(lang);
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
        onSuccess={(user) => {
          if (redirectAfterLogin !== undefined) {
            router.replace(redirectAfterLogin);
            return;
          }
          router.replace(roleLanding(user.role));
        }}
      />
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
