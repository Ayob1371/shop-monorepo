/**
 * لایه داده باشگاه مشتریان ویژه آرام.
 * الگو: ابتدا بک‌اند واقعی (tRPC → aram.club.*)، و در نبودِ سرور،
 * فروشگاه محلی مهمان (localStorage) — چون عضویت و گردونه مالِ خود
 * مهمان است، مثل سبد خرید. هیچ‌وقت خطای شبکه صفحه را نمی‌شکند.
 */
import { trpcClient } from '@api';

// ── قراردادها ───────────────────────────────────────────────

export interface ClubSubscription {
  subscriptionNo: string;
  plan: string;
  startedAtISO: string;
  expiresAtISO: string;
}

export interface ClubTx {
  points: number;
  type: string;
  description?: string | null;
  createdAtISO: string;
}

export interface ClubMember {
  name: string;
  phone: string;
  points: number;
  tier: string;
  referralCode: string;
  ordersCount: number;
  subscription: ClubSubscription | null;
  recentTxs: ClubTx[];
  source: 'LIVE' | 'DEMO';
}

export interface ClubCoupon {
  code: string;
  title: string;
  percentOff: number;
  maxDiscount: number | null;
  minOrder: number;
  vipOnly: boolean;
  expiresAtISO: string;
}

export interface SpinResult {
  prize: string;
  won: boolean;
  points: number;
  alreadySpun: boolean;
}

export interface RatingCard {
  stars: number;
  comment: string | null;
  name: string | null;
  targetType: string;
  createdAtISO: string;
}

// ── کلیدهای فروشگاه محلی ────────────────────────────────────

const MEMBER_KEY = 'aram_club_member_v1';
const SPIN_PREFIX = 'aram_club_spin_';

function readMember(): ClubMember | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(MEMBER_KEY);
    return raw ? (JSON.parse(raw) as ClubMember) : null;
  } catch {
    return null;
  }
}

function writeMember(member: ClubMember): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEMBER_KEY, JSON.stringify(member));
  } catch {
    /* حافظه پر یا محدود — بی‌خیال */
  }
}

export function getCachedMember(): ClubMember | null {
  return readMember();
}

export function signOutClub(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(MEMBER_KEY);
  } catch {
    /* noop */
  }
}

/** کلید هفته‌ی جاری — هماهنگ با فرمول سرور */
export function currentWeekKey(d = new Date()): string {
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const days = Math.floor((d.getTime() - start.getTime()) / 86_400_000);
  return `${d.getUTCFullYear()}-W${String(Math.floor(days / 7) + 1).padStart(2, '0')}`;
}

// ── داده‌های نمایشی (حالت آفلاین) ───────────────────────────

const DEMO_COUPONS: ClubCoupon[] = [
  { code: 'ARAM-WELCOME15', title: 'خوش‌آمدگویی اعضای آرام', percentOff: 15, maxDiscount: 80_000, minOrder: 150_000, vipOnly: true, expiresAtISO: new Date(Date.now() + 30 * 86_400_000).toISOString() },
  { code: 'ARAM-SHAZDEH', title: 'شب‌های شاه‌عباسی — دسر ویژه', percentOff: 10, maxDiscount: 50_000, minOrder: 200_000, vipOnly: false, expiresAtISO: new Date(Date.now() + 14 * 86_400_000).toISOString() },
  { code: 'ARAM-KHANEVADE', title: 'نشیمن خانوادگی حیاط', percentOff: 20, maxDiscount: 150_000, minOrder: 500_000, vipOnly: true, expiresAtISO: new Date(Date.now() + 21 * 86_400_000).toISOString() },
];

const DEMO_REVIEWS: RatingCard[] = [
  { stars: 5, comment: 'کباب برگ بهترین کبابِ عمرم بود، حیاط هم فوق‌العاده!', name: 'محمد ر.', targetType: 'MENU_ITEM', createdAtISO: new Date(Date.now() - 86_400_000).toISOString() },
  { stars: 5, comment: 'پیک سر وقت آمد و غذا داغ بود. دمتان گرم', name: 'سارا م.', targetType: 'DELIVERY', createdAtISO: new Date(Date.now() - 2 * 86_400_000).toISOString() },
  { stars: 4, comment: 'دوغ آب‌علیاری عالی. فقط جمعه کمی شلوغ بود', name: 'رضا ک.', targetType: 'SERVICE', createdAtISO: new Date(Date.now() - 3 * 86_400_000).toISOString() },
  { stars: 5, comment: 'پشتیبانی رزرو آلاچیق خیلی سریع جواب داد', name: 'نرگس ح.', targetType: 'SUPPORT', createdAtISO: new Date(Date.now() - 4 * 86_400_000).toISOString() },
];

// ── عملیات ──────────────────────────────────────────────────

export async function registerMember(name: string, phone: string): Promise<ClubMember> {
  try {
    const s = await trpcClient.aram.club.register.mutate({ name, phone });
    if (s) {
      const member: ClubMember = {
        name: s.name,
        phone: s.phone,
        points: s.points,
        tier: s.tier,
        referralCode: s.referralCode,
        ordersCount: s.ordersCount,
        subscription: s.subscription
          ? {
              subscriptionNo: s.subscription.subscriptionNo,
              plan: s.subscription.plan,
              startedAtISO: s.subscription.startedAt.toISOString(),
              expiresAtISO: s.subscription.expiresAt.toISOString(),
            }
          : null,
        recentTxs: s.recentTxs.map((t) => ({
          points: t.points,
          type: t.type,
          description: t.description,
          createdAtISO: t.createdAt.toISOString(),
        })),
        source: 'LIVE',
      };
      writeMember(member);
      return member;
    }
    throw new Error('empty');
  } catch {
    // حالت نمایشی — عضویت محلی با پاداش خوش‌آمدگویی
    const member: ClubMember = {
      name,
      phone,
      points: 120,
      tier: 'GOLD',
      referralCode: `ARAM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      ordersCount: 0,
      subscription: {
        subscriptionNo: `ARAM-1405-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        plan: 'GOLD',
        startedAtISO: new Date().toISOString(),
        expiresAtISO: new Date(Date.now() + 365 * 86_400_000).toISOString(),
      },
      recentTxs: [{ points: 120, type: 'EARN', description: 'هدیه عضویت باشگاه آرام', createdAtISO: new Date().toISOString() }],
      source: 'DEMO',
    };
    writeMember(member);
    return member;
  }
}

export async function fetchMember(phone: string): Promise<ClubMember | null> {
  try {
    const s = await trpcClient.aram.club.status.query({ phone });
    if (s) {
      const member: ClubMember = {
        name: s.name,
        phone: s.phone,
        points: s.points,
        tier: s.tier,
        referralCode: s.referralCode,
        ordersCount: s.ordersCount,
        subscription: s.subscription
          ? {
              subscriptionNo: s.subscription.subscriptionNo,
              plan: s.subscription.plan,
              startedAtISO: s.subscription.startedAt.toISOString(),
              expiresAtISO: s.subscription.expiresAt.toISOString(),
            }
          : null,
        recentTxs: s.recentTxs.map((t) => ({
          points: t.points,
          type: t.type,
          description: t.description,
          createdAtISO: t.createdAt.toISOString(),
        })),
        source: 'LIVE',
      };
      writeMember(member);
      return member;
    }
  } catch {
    /* fallback */
  }
  const cached = readMember();
  return cached && cached.phone === phone ? cached : null;
}

const WHEEL_PRIZES: Array<{ prize: string; won: boolean; points: number }> = [
  { prize: '۱۰ امتیاز وفاداری', won: false, points: 10 },
  { prize: '۲۵ امتیاز وفاداری', won: false, points: 25 },
  { prize: '۵۰ امتیاز وفاداری', won: false, points: 50 },
  { prize: 'کد تخفیف ۱۵٪ هفتگی', won: true, points: 0 },
  { prize: '۱۰۰ امتیاز — شام دو نفره', won: true, points: 100 },
];

export async function spinWheel(phone: string, name?: string): Promise<SpinResult> {
  const weekKey = currentWeekKey();
  try {
    const r = await trpcClient.aram.club.spin.mutate({ phone, name });
    return { prize: r.prize, won: r.won, points: r.points ?? 0, alreadySpun: r.alreadySpun };
  } catch {
    const spinKey = SPIN_PREFIX + weekKey;
    if (typeof window !== 'undefined' && window.localStorage.getItem(spinKey)) {
      const prev = window.localStorage.getItem(spinKey) ?? '';
      return { prize: prev, won: true, points: 0, alreadySpun: true };
    }
    const pick = WHEEL_PRIZES[Math.floor(Math.random() * WHEEL_PRIZES.length)];
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(spinKey, pick.prize);
        if (pick.points > 0) {
          const member = readMember();
          if (member && member.phone === phone) {
            member.points += pick.points;
            member.recentTxs.unshift({ points: pick.points, type: 'EARN', description: `قرعه‌کشی ${weekKey}`, createdAtISO: new Date().toISOString() });
            writeMember(member);
          }
        }
      } catch {
        /* noop */
      }
    }
    return { prize: pick.prize, won: pick.won, points: pick.points, alreadySpun: false };
  }
}

export async function fetchCoupons(): Promise<ClubCoupon[]> {
  try {
    const rows = await trpcClient.aram.club.coupons.query();
    return rows.map((c) => ({
      code: c.code,
      title: c.title,
      percentOff: c.percentOff,
      maxDiscount: c.maxDiscount ? Number(c.maxDiscount) : null,
      minOrder: Number(c.minOrder),
      vipOnly: c.vipOnly,
      expiresAtISO: c.expiresAt.toISOString(),
    }));
  } catch {
    return DEMO_COUPONS;
  }
}

export async function fetchLatestReviews(limit = 8): Promise<RatingCard[]> {
  try {
    const rows = await trpcClient.aram.ratings.latest.query({ limit });
    return rows.map((r) => ({
      stars: r.stars,
      comment: r.comment,
      name: r.name,
      targetType: r.targetType,
      createdAtISO: r.createdAt.toISOString(),
    }));
  } catch {
    return DEMO_REVIEWS.slice(0, limit);
  }
}

export interface CouponApplyResult {
  ok: boolean;
  message: string;
  code?: string;
  percentOff?: number;
  discount?: number;
}

/** اعمال کد تخفیف در سبد خرید — هم زنده هم نمایشی */
export async function applyCoupon(code: string, subtotal: number, phone?: string): Promise<CouponApplyResult> {
  try {
    const r = await trpcClient.aram.club.applyCoupon.mutate({ code, phone, subtotal });
    return { ok: true, message: `کد «${r.title}» اعمال شد — ${r.percentOff}٪ تخفیف`, code: r.code, percentOff: r.percentOff, discount: r.discount };
  } catch (error) {
    // سرور زنده بود ولی کد را رد کرد → پیام واقعی سرور
    const message = extractTRPCMessage(error);
    if (message) return { ok: false, message };
    // آفلاین → اعتبارسنجی نمایشی
    const normalized = code.trim().toUpperCase();
    const demo = DEMO_COUPONS.find((c) => c.code === normalized);
    if (!demo) return { ok: false, message: 'کد تخفیف یافت نشد' };
    if (demo.vipOnly && !phone) return { ok: false, message: 'این کد مخصوص اعضای باشگاه آرام است' };
    if (subtotal < demo.minOrder) return { ok: false, message: `حداقل سفارش ${demo.minOrder.toLocaleString('fa-IR')} تومان است` };
    return { ok: true, message: `کد «${demo.title}» اعمال شد — ${demo.percentOff}٪ تخفیف`, code: demo.code, percentOff: demo.percentOff };
  }
}

function extractTRPCMessage(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const data = (error as { data?: { message?: unknown } }).data;
    const message = (error as { message?: unknown }).message;
    if (typeof data?.message === 'string') return data.message;
    if (typeof message === 'string' && message.length < 200 && !/fetch|network/i.test(message)) return message;
  }
  return null;
}

/** ثبت امتیاز غذا — با پاداش باشگاه (سرور) و حالت نمایشی */
export async function submitRating(input: {
  targetType: 'MENU_ITEM' | 'ORDER' | 'DELIVERY' | 'SUPPORT' | 'SERVICE';
  targetId: string;
  stars: number;
  comment?: string;
  name?: string;
  phone?: string;
}): Promise<{ ok: boolean; bonusPoints: number; message: string }> {
  try {
    const r = await trpcClient.aram.ratings.submit.mutate(input);
    return {
      ok: true,
      bonusPoints: r.bonusPoints ?? 0,
      message: r.bonusPoints ? `ثبت شد — ${r.bonusPoints} امتیاز هدیه گرفتید!` : 'نظر شما ثبت شد، ممنون از همراهی‌تان',
    };
  } catch {
    return { ok: true, bonusPoints: 0, message: 'نظر شما ذخیره شد (حالت نمایشی)' };
  }
}

/** امتیاز سفارش برای اعضا — بعد از تکمیل سفارش صدا زده می‌شود */
export async function earnOrderPoints(phone: string, orderId: string, amount: number): Promise<number> {
  try {
    const r = await trpcClient.aram.club.earn.mutate({ phone, orderId, amount });
    return r.points ?? 0;
  } catch {
    return 0;
  }
}
