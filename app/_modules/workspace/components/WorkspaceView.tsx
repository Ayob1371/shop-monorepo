'use client';

import Link from 'next/link';
import {
  Activity, BarChart3, ChefHat, ClipboardList, CreditCard, Package,
  Settings2, ShoppingCart, Users, Wallet, Warehouse, Clock3,
} from 'lucide-react';
import { LanguageToggle, useLang } from '@ui';
import { LogoutButton } from '@/app/_modules/auth';
import styles from './workspace.module.css';

const MODULES = [
  { key: 'pos', href: '/pos', icon: CreditCard, fa: 'صندوق و فروش', en: 'POS & sales', descFa: 'ثبت سفارش، دریافت وجه و مدیریت فروش حضوری', descEn: 'Orders, payments and counter sales', group: 'daily' },
  { key: 'kitchen', href: '/kitchen', icon: ChefHat, fa: 'آشپزخانه', en: 'Kitchen', descFa: 'صف آماده‌سازی و پیگیری وضعیت سفارش‌ها', descEn: 'Preparation queue and order progress', group: 'daily' },
  { key: 'orders', href: '/orders', icon: ClipboardList, fa: 'سفارش‌ها', en: 'Orders', descFa: 'مشاهده و پیگیری سفارش‌های ثبت‌شده', descEn: 'Review and track placed orders', group: 'daily' },
  { key: 'inventory', href: '/inventory', icon: Warehouse, fa: 'انبار و مواد اولیه', en: 'Inventory', descFa: 'موجودی، ورود و خروج و کنترل کسری', descEn: 'Stock, movements and low-stock control', group: 'control' },
  { key: 'shifts', href: '/shifts', icon: Clock3, fa: 'شیفت و صندوق', en: 'Cash shifts', descFa: 'باز و بسته‌کردن شیفت و کنترل صندوق', descEn: 'Open and close shifts, reconcile cash', group: 'control' },
  { key: 'staff', href: '/staff', icon: Users, fa: 'پرسنل و دسترسی‌ها', en: 'Staff & access', descFa: 'مدیریت کاربران و نقش‌های عملیاتی', descEn: 'Manage team members and roles', group: 'control' },
  { key: 'admin', href: '/admin', icon: Settings2, fa: 'مدیریت فروشگاه', en: 'Store administration', descFa: 'تنظیمات و کنترل عملیات فروشگاه', descEn: 'Store settings and operational controls', group: 'control' },
] as const;

const PLANNED = [
  { icon: Wallet, fa: 'حسابداری و دفترکل', en: 'Accounting & ledger', faNote: 'زیرساخت مالی در حال توسعه است؛ گزارش مالی نهایی هنوز فعال نیست.', enNote: 'Financial foundation is being built; final accounting reports are not enabled yet.' },
  { icon: ShoppingCart, fa: 'خرید و تأمین‌کنندگان', en: 'Purchasing & suppliers', faNote: 'اتصال کامل خرید به موجودی و حسابداری در مرحله بعد تکمیل می‌شود.', enNote: 'Full purchasing, inventory and accounting integration is planned next.' },
  { icon: BarChart3, fa: 'گزارش‌های مدیریتی', en: 'Management reports', faNote: 'گزارش‌ها پس از اتصال همه منابع داده واقعی فعال می‌شوند.', enNote: 'Reports will be enabled after all data sources are connected.' },
] as const;

export function WorkspaceView() {
  const { lang } = useLang();
  const fa = lang === 'fa';
  return (
    <main className={styles.page} dir={fa ? 'rtl' : 'ltr'}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.brandMark}><Activity size={21} /></span>
          <div>
            <p className={styles.eyebrow}>{fa ? 'سامانه یکپارچه مدیریت رستوران' : 'RESTAURANT MANAGEMENT SUITE'}</p>
            <h1>{fa ? 'مرکز مدیریت رستوران' : 'Restaurant workspace'}</h1>
            <p className={styles.sub}>{fa ? 'دسترسی یکپارچه به عملیات روزانه، کنترل و مدیریت مجموعه' : 'A unified home for daily operations and management.'}</p>
          </div>
        </div>
        <div className={styles.actions}><LanguageToggle /><LogoutButton /></div>
      </header>

      <section className={styles.welcome}>
        <div>
          <span className={styles.live}><i />{fa ? 'محیط مدیریت' : 'MANAGEMENT WORKSPACE'}</span>
          <h2>{fa ? 'همه بخش‌های رستوران، یک‌جا' : 'Your restaurant, all in one place'}</h2>
          <p>{fa ? 'برای شروع کار، بخش موردنظر را انتخاب کنید. اطلاعات هر بخش از سرویس عملیاتی خودش دریافت می‌شود.' : 'Choose a module to get started. Each operational module loads its own service data.'}</p>
        </div>
        <div className={styles.welcomeIcon}><ChefHat size={54} strokeWidth={1.35} /></div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}><div><span>{fa ? 'عملیات روزانه' : 'DAILY OPERATIONS'}</span><h2>{fa ? 'فروش و سفارش‌ها' : 'Sales & orders'}</h2></div><small>{fa ? 'دسترسی سریع' : 'QUICK ACCESS'}</small></div>
        <div className={styles.grid}>
          {MODULES.filter(m => m.group === 'daily').map(({key,href,icon:Icon,fa:label,en:labelEn,descFa,descEn}) => (
            <Link key={key} href={href} className={styles.moduleCard}>
              <span className={styles.moduleIcon}><Icon size={22}/></span><span className={styles.arrow}>↗</span>
              <strong>{fa ? label : labelEn}</strong><p>{fa ? descFa : descEn}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}><div><span>{fa ? 'کنترل مجموعه' : 'BUSINESS CONTROL'}</span><h2>{fa ? 'مدیریت و منابع' : 'Management & resources'}</h2></div></div>
        <div className={styles.grid}>
          {MODULES.filter(m => m.group === 'control').map(({key,href,icon:Icon,fa:label,en:labelEn,descFa,descEn}) => (
            <Link key={key} href={href} className={styles.moduleCard}>
              <span className={styles.moduleIcon}><Icon size={22}/></span><span className={styles.arrow}>↗</span>
              <strong>{fa ? label : labelEn}</strong><p>{fa ? descFa : descEn}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}><div><span>{fa ? 'نقشه راه محصول' : 'PRODUCT ROADMAP'}</span><h2>{fa ? 'بخش‌های در حال تکمیل' : 'Under development'}</h2></div></div>
        <div className={styles.plannedGrid}>
          {PLANNED.map(({icon:Icon,fa:label,en:labelEn,faNote,enNote}) => (
            <article key={label} className={styles.plannedCard}>
              <span className={styles.plannedIcon}><Icon size={20}/></span>
              <div><strong>{fa ? label : labelEn}</strong><p>{fa ? faNote : enNote}</p></div>
              <span className={styles.status}>{fa ? 'در حال توسعه' : 'IN PROGRESS'}</span>
            </article>
          ))}
        </div>
      </section>
      <footer className={styles.footer}>{fa ? 'سامانه مدیریت رستوران · نسخه توسعه' : 'Restaurant management suite · Development build'}</footer>
    </main>
  );
}
