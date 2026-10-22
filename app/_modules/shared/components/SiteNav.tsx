'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarCheck,
  LifeBuoy,
  ReceiptText,
  Sparkles,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react';
import { cx, useLang } from '../lib';
import styles from './SiteNav.module.css';

/**
 * The customer-facing quick-nav strip. One compact component used on every
 * public surface so nobody ever has to type a URL. Staff routes are
 * deliberately ABSENT here — the public site must not even hint at them.
 * Two variants: sticky top bar on subpages, inline strip under the home
 * header. Theme-aware via CSS variables (sea & bagh both supported).
 */

const LINKS = [
  { key: 'orders', href: '/orders', icon: ReceiptText, fa: 'سفارش‌ها', en: 'Orders' },
  { key: 'reserve', href: '/reserve', icon: CalendarCheck, fa: 'رزرو', en: 'Reserve' },
  { key: 'club', href: '/club', icon: Sparkles, fa: 'باشگاه', en: 'VIP Club' },
  { key: 'support', href: '/support', icon: LifeBuoy, fa: 'پشتیبانی', en: 'Support' },
] as const;

export function SiteNav({ sticky = true }: { sticky?: boolean }) {
  const { lang } = useLang();
  const pathname = usePathname();

  const chips = [
    { key: 'home', href: '/', icon: UtensilsCrossed, label: lang === 'fa' ? 'خانه' : 'Home' },
    ...LINKS.map((l) => ({ key: l.key, href: l.href, icon: l.icon, label: l[lang] })),
    { key: 'account', href: '/login', icon: UserRound, label: lang === 'fa' ? 'حساب من' : 'Account' },
  ];

  function isActive(href: string): boolean {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <nav aria-label={lang === 'fa' ? 'منوی سریع آرام' : 'Aram quick nav'} className={cx(styles.bar, sticky ? styles.sticky : styles.inline)}>
      <div className={styles.row}>
        {chips.map(({ key, href, icon: Icon, label }) => (
          <Link
            key={key}
            href={href}
            aria-current={isActive(href) ? 'page' : undefined}
            className={cx(styles.chip, isActive(href) && styles.chipActive)}
          >
            <Icon size={14} aria-hidden />
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
