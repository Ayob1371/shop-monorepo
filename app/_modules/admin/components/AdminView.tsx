'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { cx, formatNumber, formatPrice, LanguageToggle, useLang } from '@ui';
import { AccountingView, usePosOrders } from '@pos';
import { getHoldsState, getServerHoldsState, seedDemoHolds, subscribeHolds } from '@dinein';
import {
  computeAdminStats,
  getPurchases,
  seedAdminDemo,
} from '../data/analytics';
import { ChangePasswordCard, LogoutButton } from '@/app/_modules/auth';
import { HeroManager } from './HeroManager';
import { ManageOrders } from './ManageOrders';
import { ManageSpaces } from './ManageSpaces';
import { SettingsForm } from './SettingsForm';
import { getAdminStrings } from '../lib/i18n';
import styles from './admin.module.css';

/**
 * The admin desk, three zones of the v1 contract: performance stats
 * (derived from the live registries through module doors), shop
 * settings (the live config store with its audit trail), and
 * operations control (admin-side cancellation). No nav link on guest
 * surfaces — like /kitchen, it is a staff route.
 */
export function AdminView() {
  const { lang } = useLang();
  const strings = getAdminStrings(lang);
  const state = usePosOrders();
  const holds = useMemo(() => getHoldsState(), []);
  const [holdsTick, setHoldsTick] = useState(0);

  useEffect(() => {
    seedAdminDemo();
    const id = setInterval(() => setHoldsTick((value) => value + 1), 10_000);
    return () => clearInterval(id);
  }, []);

  const stats = computeAdminStats(state.orders);
  void holds; void holdsTick; // holds read via computeAdminStats (module door)

  const cards: readonly { label: string; value: string; accent?: boolean }[] = [
    { label: strings.stats.totalRevenue, value: formatPrice(stats.totalRevenue), accent: true },
    { label: strings.stats.onlineRevenue, value: formatPrice(stats.onlineRevenue) },
    { label: strings.stats.counterRevenue, value: formatPrice(stats.counterRevenue) },
    { label: strings.stats.orderCount, value: formatNumber(stats.orderCount) },
    { label: strings.stats.cancelledCount, value: formatNumber(stats.cancelledCount) },
    { label: strings.stats.avgTicket, value: formatPrice(stats.avgTicket) },
    { label: strings.stats.biggestTicket, value: formatPrice(stats.biggestTicket) },
    { label: strings.stats.sessionsActive, value: formatNumber(stats.sessionsActive) },
    { label: strings.stats.holdsActive, value: formatNumber(stats.holdsActive) },
    { label: strings.stats.depositsTaken, value: formatPrice(stats.depositsTotal) },
    { label: strings.stats.purchases, value: formatPrice(stats.purchasesTotal) },
    { label: strings.stats.grossMargin, value: `${formatNumber(stats.grossMargin)}%`, accent: true },
  ];

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>{strings.title}</h1>
          <p className={styles.subtitle}>{strings.subtitle}</p>
        </div>
        <LanguageToggle />
        <LogoutButton />
      </div>

      <section className={styles.zone}>
        <h2 className={styles.heading}>{strings.stats.heading}</h2>
        <div className={styles.statsGrid}>
          {cards.map((card) => (
            <div key={card.label} className={cx(styles.statCard, card.accent === true && styles.statAccent)}>
              <span className={styles.statLabel}>{card.label}</span>
              <span className={styles.statValue}>{card.value}</span>
            </div>
          ))}
        </div>
        <p className={styles.note}>{strings.stats.note}</p>
      </section>

      <SettingsForm />

      <section className={styles.zone}>
        <h2 className={styles.heading}>{lang === 'fa' ? 'بنر سینمایی صفحه اول' : 'Home cinematic banner'}</h2>
        <p className={styles.note}>
          {lang === 'fa'
            ? 'عکس اول صفحه از اینجا عوض می‌شود؛ سایت اندازه عکس را خودش تشخیص می‌دهد و قاب را پر می‌کند.'
            : 'Swap the top-of-home photo here; the site auto-detects the size and fits the frame.'}
        </p>
        <HeroManager />
      </section>

      <section className={styles.zone}>
        <h2 className={styles.heading}>{lang === 'fa' ? 'فضاهای رزرو — عکس و توضیح' : 'Reservation spaces — photos & copy'}</h2>
        <p className={styles.note}>
          {lang === 'fa'
            ? 'عکس واقعی هر آلاچیق/تخت را آپلود کنید؛ توضیح و ظرفیت را تنظیم کنید. تغییرات بلافاصله در صفحه رزرو می‌آید.'
            : 'Upload real photos per gazebo/bed, tune the copy and capacity. Changes appear on the reservation page instantly.'}
        </p>
        <ManageSpaces />
      </section>

      <section className={styles.zone}>
        <h2 className={styles.heading}>{strings.manage.heading}</h2>
        <ManageOrders />
      </section>

      <section className={styles.zone}>
        <h2 className={styles.heading}>{strings.manage.ordersHeading}</h2>
        {getPurchases().length === 0 ? null : (
          <ul className={styles.purchaseList}>
            {getPurchases().map((purchase) => (
              <li key={purchase.id} className={styles.purchaseRow}>
                <span dir="auto">{purchase.supplier}</span>
                <span className={styles.purchaseTotal}>{formatPrice(purchase.total)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.zone}>
        <h2 className={styles.heading}>{lang === 'fa' ? 'حسابداری رستوران' : 'Restaurant accounting'}</h2>
        <p className={styles.note}>
          {lang === 'fa'
            ? 'چرخهٔ پول: فروش و وصولی، دفتر بدهی مشتری‌های ثابت، هزینه‌ها و جریان نقدی صندوق. این بخش فقط برای مدیران و صندوقدارِ ارشد باز است؛ کاسیر عادی هیچ دسترسی‌ای به آن ندارد.'
            : 'The money cycle: sales and collections, the customer debt ledger, expenses and cash-box flow. Only managers and the senior cashier can open this — regular cashiers have no access.'}
        </p>
        <AccountingView />
      </section>

      <section className={styles.zone}>
        <h2 className={styles.heading}>{lang === 'fa' ? 'استخدام و نظارت بر پرسنل' : 'Hiring & staff supervision'}</h2>
        <p className={styles.note}>
          {lang === 'fa'
            ? 'آشپز، صندوقدار و انباردار با نقش تخصصی استخدام کنید؛ دسترسی هر نفر به بخش‌های عملیاتی (آشپزخانه، صندوق، انبار) را تعیین کنید، فعالیت و ورودهایشان را ببینید و در صورت نیاز قفلشان کنید.'
            : 'Hire chefs, cashiers and warehouse keepers with their own role, set per-person access to kitchen, POS and warehouse, watch logins and activity, and lock accounts when needed.'}
        </p>
        <Link href="/staff" className={styles.staffLink}>
          {lang === 'fa' ? 'مدیریت پرسنل →' : 'Open staff management →'}
        </Link>
      </section>

      <section className={styles.zone}>
        <h2 className={styles.heading}>{lang === 'fa' ? 'امنیت حساب من' : 'My account security'}</h2>
        <ChangePasswordCard />
      </section>
    </main>
  );
}
