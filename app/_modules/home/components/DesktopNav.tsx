'use client';

import { useRouter } from 'next/navigation';
import { Navigation, Phone, ReceiptText } from 'lucide-react';
import { useLang, ThemeToggle } from '@ui';
import { getHomeStrings } from '../lib/i18n';

/** Desktop-only header navigation — dock's actions as inline links. */
export function DesktopNav() {
  const { lang } = useLang();
  const t = getHomeStrings(lang);
  const router = useRouter();

  const links = [
    {
      key: 'orders',
      label: t.dock.orders,
      icon: ReceiptText,
      run: () => router.push('/orders'),
    },
    {
      key: 'call',
      label: t.dock.call,
      icon: Phone,
      run: () => {
        window.location.href = `tel:${t.footer.phone.replace(/\s/g, '')}`;
      },
    },
    {
      key: 'directions',
      label: t.dock.directions,
      icon: Navigation,
      run: () => {
        window.open(
          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.dock.mapQuery)}`,
          '_blank',
          'noopener',
        );
      },
    },
  ];

  return (
    <nav aria-label={t.dock.label} className="hidden items-center gap-1 lg:flex">
      {links.map(({ key, label, icon: Icon, run }) => (
        <button
          key={key}
          type="button"
          onClick={run}
          className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-brand-soft hover:text-brand"
        >
          <Icon size={14} aria-hidden />
          {label}
        </button>
      ))}
      <ThemeToggle className="ms-2" />
    </nav>
  );
}
