'use client';

/**
 * اسکلت مشترک پرسنلی — ساید‌بار واضح برای صندوق/حسابداری/رمز.
 * روی دسکتاپ نوار کناری ثابت (سمت راست در RTL)؛ روی موبایل نوار تب افقی بالا.
 * هیچ منطق داده‌ای ندارد — فقط چیدمان.
 */
import type { ReactNode } from 'react';
import { cx, LanguageToggle, useLang } from '@ui';
import { useSession, LogoutButton } from '@/app/_modules/auth';
import styles from './shell.module.css';

export interface ShellItem {
  key: string;
  label: string;
  hint?: string;
}

export function StaffShell({
  items,
  activeKey,
  onChange,
  children,
}: {
  items: ShellItem[];
  activeKey: string;
  onChange: (key: string) => void;
  children: ReactNode;
}) {
  const { lang } = useLang();
  const session = useSession();
  const user = session.status === 'authenticated' ? session.user : null;
  const who = user?.name ?? '';

  return (
    <div className={styles.frame}>
      <aside className={styles.side}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            آ
          </span>
          <span className={styles.brandText}>{lang === 'fa' ? 'رستوران آرام' : 'Aram Restaurant'}</span>
        </div>
        <nav className={styles.nav} aria-label={lang === 'fa' ? 'بخش‌ها' : 'Sections'}>
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              className={cx(styles.navBtn, item.key === activeKey && styles.navActive)}
              onClick={() => onChange(item.key)}
            >
              <span className={styles.navLabel}>{item.label}</span>
              {item.hint ? <span className={styles.navHint}>{item.hint}</span> : null}
            </button>
          ))}
        </nav>
        <div className={styles.sideFoot}>
          {who !== '' ? <p className={styles.who}>{who}</p> : null}
          <div className={styles.footRow}>
            <LanguageToggle />
            <LogoutButton />
          </div>
        </div>
      </aside>
      <div className={styles.body}>{children}</div>
    </div>
  );
}
