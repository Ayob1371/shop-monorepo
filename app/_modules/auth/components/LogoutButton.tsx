'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, useLang } from '@ui';
import { logout, useSession } from '../hooks/useSession';

/**
 * The single logout control for every staff toolbar. Server-revokes the
 * session, clears the local token, then lands the user on the surface
 * their next step is: customers back to the storefront, staff to the
 * sign-in door. (The customer nav uses its own chip-styled control.)
 */
export function LogoutButton({ redirectTo }: { redirectTo?: string }) {
  const router = useRouter();
  const { lang } = useLang();
  const { user } = useSession();
  const [busy, setBusy] = useState(false);

  async function handleLogout(): Promise<void> {
    setBusy(true);
    try {
      await logout();
    } finally {
      setBusy(false);
    }
    router.replace(redirectTo ?? (user?.role === 'CUSTOMER' ? '/' : '/login'));
    router.refresh();
  }

  return (
    <Button variant="secondary" loading={busy} onClick={handleLogout}>
      {lang === 'fa' ? 'خروج' : 'Sign out'}
    </Button>
  );
}
