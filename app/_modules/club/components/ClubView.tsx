'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Input, LanguageToggle, StarRating } from '@ui';
import { MENU_ITEMS } from '@home';
import {
  fetchCoupons,
  fetchLatestReviews,
  getCachedMember,
  registerMember,
  signOutClub,
  submitRating,
  type ClubCoupon,
  type ClubMember,
  type RatingCard,
  type SpinResult,
} from '../data/clubApi';
import { LuckWheel } from './LuckWheel';
import styles from '../club.module.css';

const TIER_STEPS: Record<string, number> = { BRONZE: 0, SILVER: 250, GOLD: 750, PLATINUM: 2000 };

const TARGET_LABEL: Record<string, string> = {
  MENU_ITEM: 'غذا',
  ORDER: 'سفارش',
  DELIVERY: 'ارسال',
  SUPPORT: 'پشتیبانی',
  SERVICE: 'خدمات',
};

const PERKS = [
  { icon: '🎁', title: 'امتیاز از هر سفارش', text: 'روی هر ۱۰ هزار تومان، ۱ امتیاز وفاداری — قابل تبدیل به جایزه' },
  { icon: '🎟️', title: 'کدهای تخفیف اختصاصی', text: 'کوپن‌های ویژه اعضا در سبد خرید و منوی فصلی' },
  { icon: '🎡', title: 'گردونه شانس هفتگی', text: 'هر هفته یک چرخش رایگان تا شام دو نفره' },
  { icon: '⭐', title: 'نظر بده، امتیاز بگیر', text: 'برای هر نظر درباره غذاها ۵ امتیاز هدیه' },
] as const;

/**
 * باشگاه مشتریان ویژه رستوران آرام — ثبت‌نام، کارت عضویت، امتیاز،
 * گردونه هفتگی، کوپن‌ها و دیوار نظرات.
 */
export function ClubView() {
  const [member, setMember] = useState<ClubMember | null>(null);
  const [booted, setBooted] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coupons, setCoupons] = useState<ClubCoupon[]>([]);
  const [reviews, setReviews] = useState<RatingCard[]>([]);
  const [copied, setCopied] = useState(false);

  // فرم ثبت نظر
  const [reviewItem, setReviewItem] = useState('m1');
  const [reviewStars, setReviewStars] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);

  const refreshMember = useCallback((next: ClubMember | null) => setMember(next), []);

  useEffect(() => {
    const cached = getCachedMember();
    setMember(cached);
    setBooted(true);
    fetchCoupons().then(setCoupons);
    fetchLatestReviews(8).then(setReviews);
  }, []);

  const handleRegister = async () => {
    if (!name.trim() || !/^09\d{9}$/.test(phone.trim())) {
      setError('نام و شماره موبایل معتبر (09xxxxxxxxx) لازم است');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await registerMember(name.trim(), phone.trim());
      refreshMember(next);
    } finally {
      setBusy(false);
    }
  };

  const handleSpun = () => {
    if (member) {
      // امتیاز ممکن است تغییر کرده باشد — بازخوانی سبک
      setMember({ ...member });
    }
  };

  const handleReview = async () => {
    setBusy(true);
    setReviewMsg(null);
    try {
      const r = await submitRating({
        targetType: 'MENU_ITEM',
        targetId: reviewItem,
        stars: reviewStars,
        comment: reviewText.trim() || undefined,
        name: member?.name,
        phone: member?.phone,
      });
      setReviewMsg(r.message);
      setReviewText('');
      fetchLatestReviews(8).then(setReviews);
    } finally {
      setBusy(false);
    }
  };

  const copyReferral = async () => {
    if (!member) return;
    try {
      await navigator.clipboard.writeText(member.referralCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard مجوز ندارد */
    }
  };

  const tierPoints = member ? (TIER_STEPS[member.tier] ?? 0) : 0;
  const nextTier = member
    ? Object.entries(TIER_STEPS).find(([, v]) => v > tierPoints)?.[0] ?? 'PLATINUM'
    : null;

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <div>
          <h1 className={styles.title}>باشگاه مشتریان ویژه آرام</h1>
          <p className={styles.subtitle}>عضو شوید، امتیاز جمع کنید، از مزایا لذت ببرید</p>
        </div>
        <LanguageToggle />
      </div>

      {/* ── هیرو مزایا ── */}
      <section className={styles.hero}>
        <div className={styles.heroBadge}>عضویت طلایی ۱۴۰۵</div>
        <h2 className={styles.heroTitle}>مهمانِ همیشگی آرام باشید</h2>
        <div className={styles.perksGrid}>
          {PERKS.map((perk) => (
            <div key={perk.title} className={styles.perk}>
              <span className={styles.perkIcon}>{perk.icon}</span>
              <strong>{perk.title}</strong>
              <p>{perk.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── عضویت / ثبت‌نام ── */}
      {booted && member ? (
        <section className={styles.memberZone}>
          <div className={styles.memberCard}>
            <div className={styles.cardTop}>
              <span className={styles.cardBrand}>رستوران سنتی آرام</span>
              <span className={styles.cardTier}>{member.tier === 'GOLD' ? 'طلایی' : member.tier === 'SILVER' ? 'نقره‌ای' : member.tier === 'PLATINUM' ? 'پلاتینیوم' : 'برنزی'}</span>
            </div>
            <div className={styles.cardNo}>{member.subscription?.subscriptionNo ?? member.referralCode}</div>
            <div className={styles.cardName}>{member.name}</div>
            <div className={styles.cardMeta}>
              <span>امتیاز: <strong>{member.points.toLocaleString('fa-IR')}</strong></span>
              <span>سفارش‌ها: {member.ordersCount.toLocaleString('fa-IR')}</span>
              {member.subscription ? (
                <span>اعتبار تا {new Date(member.subscription.expiresAtISO).toLocaleDateString('fa-IR')}</span>
              ) : null}
            </div>
            <div className={styles.cardCode}>{member.referralCode}</div>
          </div>

          <div className={styles.memberSide}>
            <div className={styles.progressCard}>
              <h3>مسیر امتیاز</h3>
              <div className={styles.progressBar}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${Math.min(100, (member.points / 2000) * 100)}%` }}
                />
              </div>
              <p>
                {member.points.toLocaleString('fa-IR')} امتیاز دارید
                {nextTier && nextTier !== 'PLATINUM' ? ` — ${nextTier === 'SILVER' ? '۲۵۰' : '۷۵۰'} امتیاز تا سطح بعدی` : ' — سطح پلاتینیوم!'}
              </p>
              <Button variant="ghost" size="sm" onClick={copyReferral}>
                {copied ? 'کپی شد ✓' : `کد معرف: ${member.referralCode}`}
              </Button>
            </div>

            {member.recentTxs.length > 0 ? (
              <div className={styles.txCard}>
                <h3>آخرین تراکنش‌های امتیاز</h3>
                <ul>
                  {member.recentTxs.slice(0, 5).map((tx, i) => (
                    <li key={`${tx.createdAtISO}-${i}`}>
                      <span>{tx.description ?? tx.type}</span>
                      <strong className={tx.points >= 0 ? styles.txPlus : styles.txMinus}>
                        {tx.points >= 0 ? '+' : ''}
                        {tx.points.toLocaleString('fa-IR')}
                      </strong>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <Button variant="ghost" size="sm" onClick={() => { signOutClub(); refreshMember(null); }}>
              خروج از حساب باشگاه
            </Button>
          </div>
        </section>
      ) : booted ? (
        <section className={styles.joinZone}>
          <Card className={styles.joinCard}>
            <h2>همین حالا عضو شوید</h2>
            <p>ثبت‌نام رایگان است؛ بلافاصله شماره اشتراک و ۱۲۰ امتیاز هدیه می‌گیرید.</p>
            <div className={styles.joinForm}>
              <Input label="نام و نام خانوادگی" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلا زهرا محمدی" />
              <Input label="شماره موبایل" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09xxxxxxxxx" inputMode="numeric" dir="ltr" />
              {error ? <span className={styles.error}>{error}</span> : null}
              <Button onClick={handleRegister} loading={busy} size="lg">دریافت کارت عضویت</Button>
            </div>
          </Card>
        </section>
      ) : null}

      {/* ── گردونه شانس ── */}
      {member ? (
        <section className={styles.zone}>
          <LuckWheel
            phone={member.phone}
            name={member.name}
            onSpun={handleSpun}
          />
        </section>
      ) : null}

      {/* ── کوپن‌ها ── */}
      <section className={styles.zone}>
        <h2 className={styles.zoneTitle}>کوپن‌های فعال</h2>
        <div className={styles.couponGrid}>
          {coupons.map((c) => (
            <div key={c.code} className={styles.coupon}>
              <div className={styles.couponNotch} aria-hidden />
              <div className={styles.couponHead}>
                <strong>{c.percentOff}٪ تخفیف</strong>
                {c.vipOnly ? <span className={styles.vipTag}>ویژه اعضا</span> : null}
              </div>
              <p className={styles.couponTitle}>{c.title}</p>
              <code className={styles.couponCode}>{c.code}</code>
              <span className={styles.couponMeta}>
                حداقل سفارش {c.minOrder.toLocaleString('fa-IR')} تومان
                {c.maxDiscount ? ` · سقف ${c.maxDiscount.toLocaleString('fa-IR')}` : ''}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* ── ثبت نظر درباره غذا ── */}
      <section className={styles.zone}>
        <h2 className={styles.zoneTitle}>نظر شما درباره غذاها</h2>
        <Card className={styles.reviewForm}>
          <div className={styles.reviewRow}>
            <label>
              انتخاب غذا
              <select value={reviewItem} onChange={(e) => setReviewItem(e.target.value)} className={styles.select}>
                {MENU_ITEMS.map((item) => (
                  <option key={item.id} value={item.id}>{item.nameFa}</option>
                ))}
              </select>
            </label>
            <div>
              امتیاز شما
              <StarRating value={reviewStars} onChange={setReviewStars} size="lg" />
            </div>
          </div>
          <textarea
            className={styles.textarea}
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            placeholder="طعم، کیفیت، سرو… هرچه دوست دارید بنویسید (اختیاری)"
            rows={3}
          />
          {member?.phone && reviewStars >= 1 ? (
            <p className={styles.bonusHint}>با ثبت نظر، ۵ امتیاز هدیه می‌گیرید 🎁</p>
          ) : null}
          {reviewMsg ? <p className={styles.successMsg}>{reviewMsg}</p> : null}
          <Button onClick={handleReview} loading={busy}>ثبت نظر</Button>
        </Card>
      </section>

      {/* ── دیوار نظرات ── */}
      <section className={styles.zone}>
        <h2 className={styles.zoneTitle}>مهمان‌ها چه گفتند</h2>
        <div className={styles.reviewsGrid}>
          {reviews.map((r, i) => (
            <div key={`${r.createdAtISO}-${i}`} className={styles.reviewCard}>
              <div className={styles.reviewHead}>
                <StarRating value={r.stars} size="sm" />
                <span className={styles.reviewTarget}>{TARGET_LABEL[r.targetType] ?? r.targetType}</span>
              </div>
              {r.comment ? <p className={styles.reviewText}>{r.comment}</p> : null}
              <span className={styles.reviewName}>{r.name ?? 'مهمان آرام'}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
