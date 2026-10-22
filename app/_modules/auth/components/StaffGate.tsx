'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LockKeyhole, ShieldAlert } from 'lucide-react';
import { dirOf, Spinner, useLang } from '@ui';
import { useSession } from '../hooks/useSession';
import { guardForPath } from '../data/routeGuard';

/**
 * The friendly UX layer on top of the middleware's hard cookie gate:
 * spinner while the session resolves, a lock card for guests (with the
 * staff sign-in door), and an access-denied card for signed-in roles that
 * do not own the surface. Authorized staff see their view unchanged.
 */
export function StaffGate({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const pathname = usePathname();
  const { lang } = useLang();
  const rule = guardForPath(pathname);

  const allowed =
    rule === null ||
    (session.status === 'authenticated' && rule.roles.includes(session.user.role));

  if (session.status === 'checking') {
    return (
      <main className="grid min-h-dvh place-items-center bg-surface">
        <Spinner size="lg" />
      </main>
    );
  }

  if (session.status === 'guest') {
    return (
      <main
        dir={dirOf(lang)}
        className="grid min-h-dvh place-items-center bg-surface p-6 text-ink"
      >
        <div className="w-full max-w-sm rounded-3xl border border-line bg-card p-8 text-center shadow-sm">
          <LockKeyhole size={28} aria-hidden className="mx-auto text-brand" />
          <p className="mt-4 text-base font-bold">
            {lang === 'fa' ? 'بخش پرسنلی آرام' : 'Aram Staff Area'}
          </p>
          <p className="mt-2 text-xs leading-6 text-ink-muted">
            {lang === 'fa'
              ? 'این صفحه فقط برای پرسنل رستوران است. برای ورود با حساب پرسنلی وارد شوید.'
              : 'This page is for restaurant staff only. Sign in with a staff account to continue.'}
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex rounded-2xl bg-brand px-5 py-2.5 text-sm font-bold text-brand-contrast transition-transform active:scale-95"
          >
            {lang === 'fa' ? 'ورود پرسنل' : 'Staff sign-in'}
          </Link>
        </div>
      </main>
    );
  }

  if (!allowed) {
    const role = session.user.role;
    return (
      <main
        dir={dirOf(lang)}
        className="grid min-h-dvh place-items-center bg-surface p-6 text-ink"
      >
        <div className="w-full max-w-sm rounded-3xl border border-line bg-card p-8 text-center shadow-sm">
          <ShieldAlert size={28} aria-hidden className="mx-auto text-warning" />
          <p className="mt-4 text-base font-bold">
            {lang === 'fa' ? 'دسترسی ندارید' : 'Access denied'}
          </p>
          <p className="mt-2 text-xs leading-6 text-ink-muted">
            {lang === 'fa'
              ? `حساب شما (${role}) اجازه ورود به این بخش را ندارد.`
              : `Your account (${role}) is not allowed on this surface.`}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex rounded-2xl bg-brand px-5 py-2.5 text-sm font-bold text-brand-contrast transition-transform active:scale-95"
          >
            {lang === 'fa' ? 'بازگشت به فروشگاه' : 'Back to storefront'}
          </Link>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
