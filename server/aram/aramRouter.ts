// ==========================================================
// ARAM ROUTER — افزونه‌های رستوران آرام (Wave 2)
// نظرات ستاره‌دار · باشگاه مشتریان VIP · قرعه‌کشی هفتگی · کوپن
// پشتیبانی (تیکت) · مدیریت پرسنل + لاگ ورود · انبار · فاکتور چاپ
// فرانت با fallback محلی کار می‌کند؛ این روتر منبع حقیقت ماندگار است.
// ==========================================================
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { hash } from '@node-rs/argon2';
import { AmountUnit, Permission, SystemRole, CustomerTier, RatingTargetType, TicketState } from '@prisma/client';
import { router, publicProcedure, authedProcedure, getRolePermissions } from '@shop/core';
import { prisma } from '@shop/database';
import { SPACES as SPACES_DEFAULTS } from '@/app/_modules/reservation/data/spaces';
import { getInventoryQueue } from '../../modules/inventory/queue';
import { convertAmountUnitForDisplay, toCanonicalRial } from '../../modules/core-finance/domain/amount-unit';
import { buildSaleLineSnapshots } from '../../modules/orders/src/domain/sale-line-snapshot';

// ── هلپرها ──────────────────────────────────────────────────

const PHONE = z.string().regex(/^09\d{9}$/, 'شماره موبایل معتبر نیست (مثل 0913...)');

/** ارقام فارسی/عربی → لاتین (برای موبایل و اعداد ورودی مدیریت). */
function toEnDigits(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** procedure احراز‌شده + چک پرمیشن از ماتریس واحد هسته */
function requirePermission(permission: Permission) {
  return authedProcedure.use(({ ctx, next }) => {
    const role = (ctx.user?.role ?? 'CUSTOMER') as SystemRole;
    const perms = getRolePermissions(role);
    if (!perms.has(Permission.ALL_PERMISSIONS) && !perms.has(permission)) {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'برای این عملیات دسترسی ندارید' });
    }
    return next({ ctx: { ...ctx, user: ctx.user! } });
  });
}

const MANAGE_USERS = requirePermission(Permission.MANAGE_USERS);
const READ_PERM = requirePermission(Permission.READ);
const WRITE_PERM = requirePermission(Permission.WRITE);
const INVENTORY_READ = requirePermission(Permission.INVENTORY_READ);
const INVENTORY_ADJUST = requirePermission(Permission.INVENTORY_ADJUST);

function randomCode(len: number): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/** کلید هفته برای قرعه‌کشی هفتگی — مثل 2026-W43 */
function weekKey(d = new Date()): string {
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const days = Math.floor((d.getTime() - start.getTime()) / 86_400_000);
  return `${d.getUTCFullYear()}-W${String(Math.floor(days / 7) + 1).padStart(2, '0')}`;
}

function nextYear(): Date {
  return new Date(Date.now() + 365 * 86_400_000);
}

async function awardPoints(phone: string, points: number, type: 'EARN' | 'REVIEW_BONUS', orderId?: string, description?: string) {
  const customer = await prisma.customer.findFirst({ where: { phone } });
  if (!customer) return null;
  const [tx] = await prisma.$transaction([
    prisma.loyaltyTransaction.create({
      data: { customerId: customer.id, points, type, orderId, description },
    }),
    prisma.customer.update({ where: { id: customer.id }, data: { loyaltyPoints: { increment: points } } }),
  ]);
  return tx;
}

/** وضعیت کامل باشگاه — توسط register و status استفاده می‌شود */
async function clubStatus(phone: string) {
  const customer = await prisma.customer.findFirst({ where: { phone } });
  if (!customer) return null;
  const [subscription, txs, ordersCount] = await Promise.all([
    prisma.vipSubscription.findFirst({
      where: { customerId: customer.id, active: true, expiresAt: { gt: new Date() } },
      orderBy: { startedAt: 'desc' },
    }),
    prisma.loyaltyTransaction.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: 'desc' }, take: 8 }),
    prisma.order.count({ where: { customerId: customer.id } }),
  ]);
  return {
    name: customer.name,
    phone: customer.phone,
    points: customer.loyaltyPoints,
    tier: customer.tier,
    referralCode: customer.referralCode,
    ordersCount,
    subscription: subscription
      ? {
          subscriptionNo: subscription.subscriptionNo,
          plan: subscription.plan,
          startedAt: subscription.startedAt,
          expiresAt: subscription.expiresAt,
        }
      : null,
    recentTxs: txs.map((t) => ({ points: t.points, type: t.type, description: t.description, createdAt: t.createdAt })),
  };
}

// ── روتر ────────────────────────────────────────────────────

// ═══════════ رسانه سایت — بنر سینمایی صفحه اول (hero) ═══════════
// مدیریت عکس را آپلود می‌کند؛ فایل روی public/uploads/hero* نوشته می‌شود
// و ابعاد (w×h) سمت مرورگر تشخیص داده می‌شود تا بنر با هر نسبتی خودش
// را تنظیم کند (object-cover + aspect-ratio در فرانت).
const HERO_KEY = 'hero';
const HERO_DEFAULT = { url: '/menu/courtyard-dusk.png', w: 0, h: 0, updatedAt: null as string | null };

type HeroState = { url: string; w: number; h: number; updatedAt: string | null };

async function readHero(): Promise<HeroState> {
  const row = await prisma.siteSetting.findUnique({ where: { key: HERO_KEY } }).catch(() => null);
  if (!row) return HERO_DEFAULT;
  try {
    const parsed = JSON.parse(row.value) as Partial<HeroState>;
    return {
      url: typeof parsed.url === 'string' && parsed.url.length > 0 ? parsed.url : HERO_DEFAULT.url,
      w: typeof parsed.w === 'number' ? parsed.w : 0,
      h: typeof parsed.h === 'number' ? parsed.h : 0,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : row.updatedAt.toISOString(),
    };
  } catch {
    return HERO_DEFAULT;
  }
}

const mediaRouter = router({
  /** بنر فعلی صفحه اول — عمومی؛ فرانت با fallback کار می‌کند. */
  hero: publicProcedure.query(async () => readHero()),

  /** آپلود بنر جدید — هر سایزی؛ ابعاد سمت کلاینت خوانده و ذخیره می‌شود. */
  setHero: MANAGE_USERS
    .input(
      z.object({
        dataUrl: z
          .string()
          .regex(/^data:image\/(jpeg|png|webp|gif);base64,/, 'فرمت عکس باید JPG، PNG، WebP یا GIF باشد')
          .max(9_000_000, 'عکس بیش از حد بزرگ است (حداکثر ~۶ مگابایت)'),
        w: z.number().int().min(0).max(20000).default(0),
        h: z.number().int().min(0).max(20000).default(0),
      }),
    )
    .mutation(async ({ input }) => {
      const { ext, bytes } = decodeVerifiedImage(input.dataUrl);
      const fileName = `hero-${Date.now()}.${ext}`;
      const dir = path.join(process.cwd(), 'public', 'uploads');
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, fileName), bytes);

      // پاک‌سازی بنرهای قبلی (فقط فایل‌هایی که خودمان ساخته‌ایم)
      const previous = await readHero();
      if (previous.url.startsWith('/uploads/hero-')) {
        await fs.rm(path.join(process.cwd(), 'public', previous.url)).catch(() => null);
      }

      const next: HeroState = { url: `/uploads/${fileName}`, w: input.w, h: input.h, updatedAt: new Date().toISOString() };
      await prisma.siteSetting.upsert({
        where: { key: HERO_KEY },
        create: { key: HERO_KEY, value: JSON.stringify(next) },
        update: { value: JSON.stringify(next) },
      });
      return next;
    }),

  /** بازگشت به عکس پیش‌فرض (حذف بنر آپلودی). */
  resetHero: MANAGE_USERS.mutation(async () => {
    const previous = await readHero();
    if (previous.url.startsWith('/uploads/hero-')) {
      await fs.rm(path.join(process.cwd(), 'public', previous.url)).catch(() => null);
    }
    await prisma.siteSetting.deleteMany({ where: { key: HERO_KEY } });
    return HERO_DEFAULT;
  }),
});

/** MIME مجاز → پسوند فایل */
const IMAGE_MIME_EXT: Record<string, 'jpg' | 'png' | 'webp' | 'gif'> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** dataUrl عکس را کامل اعتبارسنجی می‌کند: MIME مجاز + حجم + بایت‌های جادویی — به ادعای کلاینت اعتماد نمی‌کنیم. */
function decodeVerifiedImage(dataUrl: string): { ext: 'jpg' | 'png' | 'webp' | 'gif'; bytes: Buffer } {
  const commaAt = dataUrl.indexOf(',');
  if (commaAt <= 0) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'ساختار dataUrl معتبر نیست' });
  }
  const header = dataUrl.slice(0, commaAt);
  const semi = header.indexOf(';');
  const mime = header.slice(5, semi > 0 ? semi : header.length);
  const ext = IMAGE_MIME_EXT[mime];
  if (!ext) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'فرمت عکس باید JPG، PNG، WebP یا GIF باشد' });
  }
  const bytes = Buffer.from(dataUrl.slice(commaAt + 1), 'base64');
  const magicOk =
    (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) ||
    (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45) ||
    (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46);
  if (bytes.length === 0 || !magicOk) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'محتوای فایل یک تصویر معتبر نیست' });
  }
  return { ext, bytes };
}

// ── عملیات زندهٔ رستوران: منو · سفارش QR · آشپزخانه · صندوق ──────────

/** هر کارمند جز مشتری — برای بوردهای عملیاتی؛ نقش‌های KITCHEN/CASHIER هم بدون WRITE پاس می‌شوند */
const OPS_STAFF = authedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role === 'CUSTOMER') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'این بخش فقط برای کارکنان است' });
  }
  return next();
});

// ── دسترسی بخش‌های تخصصی — مدیر می‌تواند برای هر نفر تنظیم کند ──
// پیش‌فرض بر پایهٔ نقش؛ اگر «sectionsManaged» باشد، فهرست صریح کاربر حرف آخر را می‌زند.
const SECTION_DEFAULTS: Record<string, string[]> = {
  ADMIN: ['kitchen', 'pos', 'inventory'],
  SUPER_ADMIN: ['kitchen', 'pos', 'inventory'],
  MANAGER: ['kitchen', 'pos', 'inventory'],
  KITCHEN: ['kitchen'],
  CASHIER: ['pos'],
  INVENTORY_MANAGER: ['inventory'],
  WAITER: [],
  SUPPORT: [],
};

async function hasSection(userId: string, role: string, section: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { sections: true, sectionsManaged: true, active: true },
  });
  if (user === null || user.active === false) return false;
  if (!user.sectionsManaged) return (SECTION_DEFAULTS[role] ?? []).includes(section);
  return user.sections.includes(section);
}

function sectionGate(section: string) {
  return authedProcedure.use(async ({ ctx, next }) => {
    if (ctx.user.role === 'CUSTOMER') {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'این بخش فقط برای کارکنان است' });
    }
    const ok = await hasSection(ctx.user.id, ctx.user.role, section);
    if (!ok) {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'دسترسی به این بخش برای شما باز نشده است' });
    }
    return next();
  });
}

const KITCHEN_GATE = sectionGate('kitchen');
const POS_GATE = sectionGate('pos');
const INV_GATE = sectionGate('inventory');

/** کانال سفارش — قرارداد contracts: میز → حضوری، آدرس → ارسال، در غیر این صورت تحویل حضوری */
function deriveChannel(tableId: string | null, deliveryAddress: string | null): 'dine-in' | 'delivery' | 'pickup' {
  if (tableId !== null) return 'dine-in';
  if (deliveryAddress !== null) return 'delivery';
  return 'pickup';
}

async function menuNameMap(ids: string[]): Promise<Map<string, { fa: string; en: string }>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.menuItem.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, nameEn: true } });
  return new Map(rows.map((r) => [r.id, { fa: r.name, en: r.nameEn ?? '' }]));
}

// محدودساز نرم ثبت سفارش عمومی (QR) — ضد هرزنامه، درون‌حافظه‌ای
const DINEIN_WINDOW_MS = 10 * 60 * 1000;
const DINEIN_MAX = 8;
const dineinBuckets = new Map<string, { count: number; resetAt: number }>();
function dineinLimited(key: string): boolean {
  const cur = dineinBuckets.get(key);
  if (cur === undefined || cur.resetAt < Date.now()) {
    dineinBuckets.set(key, { count: 0, resetAt: Date.now() + DINEIN_WINDOW_MS });
    return false;
  }
  return cur.count >= DINEIN_MAX;
}
function dineinHit(key: string): void {
  const cur = dineinBuckets.get(key);
  if (cur) cur.count += 1;
}

const menuRouter = router({
  /** منوی عمومی از دیتابیس — تک منبع حقیقت (جایگزین دیتای محلی) */
  list: publicProcedure.query(async () => {
    const items = await prisma.menuItem.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] });
    return items.map((i) => ({
      id: i.id,
      category: i.category ?? 'main',
      nameFa: i.name,
      nameEn: i.nameEn ?? '',
      price: Number(i.price ?? 0),
      priceAmountUnit: i.priceAmountUnit,
      msrp: i.msrp === null ? undefined : Number(i.msrp),
      tags: i.tags,
      prepMinutes: i.prepMinutes ?? 12,
      imageUrl: i.imageUrl ?? '',
      descFa: i.descFa ?? '',
      descEn: i.descEn ?? '',
    }));
  }),

  /** فهرست مدیریتی قیمت‌های همین فروشگاه؛ هرگز از فهرست عمومی چندمستأجری استفاده نکن. */
  adminList: MANAGE_USERS.query(async ({ ctx }) => {
    const shopId = ctx.user.shopId;
    if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
    const items = await prisma.menuItem.findMany({
      where: { shopId },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, nameEn: true, category: true, price: true, priceAmountUnit: true },
    });
    return items.map((item) => ({
      id: item.id,
      name: item.name,
      nameEn: item.nameEn ?? '',
      category: item.category ?? 'main',
      price: Number(item.price ?? 0),
      priceAmountUnit: item.priceAmountUnit,
    }));
  }),

  /** ثبت دستی واحد واقعی قیمت منو؛ هیچ مبلغی را تبدیل یا بازنویسی نمی‌کند. */
  setPriceUnit: MANAGE_USERS
    .input(z.object({ menuItemId: z.string().min(1).max(64), amountUnit: z.nativeEnum(AmountUnit) }))
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
      return prisma.$transaction(async (tx) => {
        const item = await tx.menuItem.findFirst({ where: { id: input.menuItemId, shopId }, select: { id: true } });
        if (!item) throw new TRPCError({ code: 'NOT_FOUND', message: 'قلم منو در این فروشگاه پیدا نشد' });
        await tx.menuItem.update({ where: { id: item.id }, data: { priceAmountUnit: input.amountUnit } });
        await tx.auditLog.create({ data: {
          entityType: 'MenuItem', entityId: item.id, userId: ctx.user.id,
          reason: 'تعیین دستی واحد قیمت منو: ' + input.amountUnit,
          severity: 'NOTICE',
        } });
        return { ok: true as const, amountUnit: input.amountUnit };
      });
    }),
});

const dineInRouter = router({
  /** ثبت سفارش QR/مهمان — قیمت از دیتابیس، وضعیت PENDING، کسر انبار در صف */
  submit: publicProcedure
    .input(
      z.object({
        tableId: z.string().max(60).optional(),
        guestName: z.string().max(60).optional(),
        note: z.string().max(300).optional(),
        items: z
          .array(
            z.object({
              menuItemId: z.string().min(1).max(64),
              quantity: z.number().int().min(1).max(30),
            }),
          )
          .min(1)
          .max(40),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const ipKey = `dinein|${ctx.reqInfo?.ip ?? 'noip'}`;
      if (dineinLimited(ipKey)) {
        throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'درخواست‌ها زیاد بود — کمی بعد دوباره تلاش کنید' });
      }
      const ids = [...new Set(input.items.map((i) => i.menuItemId))];
      const rows = await prisma.menuItem.findMany({ where: { id: { in: ids } } });
      if (rows.length !== ids.length) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'یکی از آیتم‌های منو موجود نیست' });
      }
      // Public QR orders must resolve to exactly one explicitly-owned shop.
      // Never fall back to the legacy global "aram-main" tenant.
      const shopIds = new Set(rows.map((row) => row.shopId).filter((id): id is string => Boolean(id)));
      if (rows.some((row) => !row.shopId) || shopIds.size !== 1) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'اقلام سفارش باید متعلق به یک فروشگاه مشخص باشند',
        });
      }
      const dineInShopId = [...shopIds][0];
      if (rows.some((row) => row.priceAmountUnit === null)) {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'واحد قیمت بعضی اقلام منو مشخص نیست؛ مدیر باید واحد واقعی هر قیمت را تعیین کند' });
      }
      const dineInUnits = new Set(rows.map((row) => row.priceAmountUnit));
      if (dineInUnits.size !== 1) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'واحد قیمت اقلام سفارش یکسان نیست' });
      }
      const orderAmountUnit = rows[0].priceAmountUnit!;
      const priceOf = new Map(rows.map((r) => [r.id, Number(r.price ?? 0)]));
      const lines = input.items.map((i) => ({
        productId: i.menuItemId,
        quantity: i.quantity,
        unitPrice: Math.round(priceOf.get(i.menuItemId) ?? 0),
        discount: 0,
        notes: input.note,
      }));
      let saleSnapshot;
      try {
        saleSnapshot = buildSaleLineSnapshots(lines);
      } catch {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'مبالغ اقلام سفارش معتبر یا در محدوده مجاز نیستند' });
      }
      const { subtotal, tax, total } = saleSnapshot;
      dineinHit(ipKey);
      const order = await prisma.order.create({
        data: {
          tableId: input.tableId ?? null,
          shopId: dineInShopId,
          status: 'PENDING',
          paymentStatus: 'UNPAID',
          amountUnit: orderAmountUnit,
          currencyCode: 'IRR',
          subtotal,
          tax,
          total,
          items: { create: saleSnapshot.lines.map((line) => ({ ...line, menuItemId: line.productId })) },
        },
      });
      // یک job برای تمام اقلام سفارش؛ کسر موجودی در Worker به‌صورت اتمیک انجام می‌شود.
      const kitchen = await prisma.warehouse.findFirst({ where: { shopId: dineInShopId, locationType: 'kitchen' } });
      if (!kitchen) {
        await prisma.order.updateMany({
          where: { id: order.id, shopId: dineInShopId, status: 'PENDING' },
          data: { status: 'DEDUCTION_FAILED', failureReason: 'انبار آشپزخانه برای این فروشگاه تعریف نشده است' },
        });
      } else {
        try {
          await getInventoryQueue().add('deduct-stock', {
            items: lines.map((line) => ({ menuItemId: line.productId, quantityOrdered: line.quantity })),
            kitchenWarehouseId: kitchen.id,
            referenceId: order.id,
            shopId: dineInShopId,
          }, {
            jobId: `order-${order.id}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: { age: 3600, count: 1000 },
            removeOnFail: { age: 86400, count: 5000 },
          });
        } catch {
          await prisma.order.updateMany({
            where: { id: order.id, shopId: dineInShopId, status: 'PENDING' },
            data: { status: 'DEDUCTION_FAILED', failureReason: 'ارسال درخواست کسر موجودی به صف ناموفق بود' },
          });
        }
      }
      return { orderId: order.id, subtotal, tax, total };
    }),

  /** پیگیری امن سفارش برای مسیر رسید/ردیاب مهمان — فیلدهای بی‌خطر */
  status: publicProcedure
    .input(z.object({ orderId: z.string().min(4).max(64) }))
    .query(async ({ input }) => {
      const o = await prisma.order.findUnique({
        where: { id: input.orderId },
        select: { id: true, status: true, paymentStatus: true, tableId: true, total: true, createdAt: true },
      });
      if (o === null) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'سفارشی با این شناسه نیست' });
      }
      return {
        id: o.id,
        status: o.status,
        paymentStatus: o.paymentStatus,
        tableId: o.tableId,
        total: Number(o.total),
        createdAtISO: o.createdAt.toISOString(),
      };
    }),
});

const kitchenRouter = router({
  /** بورد زندهٔ آشپزخانه؛ فقط سفارش‌های فروشگاه کاربر */
  board: KITCHEN_GATE.query(async ({ ctx }) => {
    const shopId = ctx.user.shopId;
    if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
    const orders = await prisma.order.findMany({
      where: { shopId, status: { in: ['PENDING', 'DEDUCTED', 'DEDUCTION_FAILED', 'PREPARING', 'READY'] } },
      orderBy: { createdAt: 'asc' },
      include: { items: true },
    });
    const names = await menuNameMap([...new Set(orders.flatMap((o) => o.items.map((i) => i.productId)))]);
    return orders.map((o) => ({
      id: o.id,
      code: '#' + o.id.slice(0, 4).toUpperCase(),
      status: o.status === 'PREPARING' || o.status === 'READY' ? o.status : 'PENDING',
      inventoryState: o.status === 'DEDUCTED' || o.status === 'PREPARING' || o.status === 'READY'
        ? 'READY' as const
        : o.status === 'DEDUCTION_FAILED' ? 'FAILED' as const : 'WAITING' as const,
      inventoryFailureReason: o.status === 'DEDUCTION_FAILED' ? o.failureReason ?? undefined : undefined,
      paymentStatus: o.paymentStatus,
      channel: deriveChannel(o.tableId, o.deliveryAddress),
      createdAtISO: o.createdAt.toISOString(),
      lines: o.items.map((i) => ({
        productId: i.productId,
        nameFa: names.get(i.productId)?.fa ?? i.productId,
        nameEn: names.get(i.productId)?.en ?? '',
        quantity: i.quantity,
        notes: i.notes ?? undefined,
      })),
      tableLabel: o.tableId ?? undefined,
    }));
  }),

  /** فقط پس از تأیید کسر موجودی، آشپزخانه می‌تواند آماده‌سازی را شروع کند. */
  advance: KITCHEN_GATE
    .input(z.object({ orderId: z.string().min(4).max(64), to: z.enum(['PREPARING', 'READY']) }))
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
      const current = await prisma.order.findFirst({ where: { id: input.orderId, shopId } });
      if (current === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'سفارش یافت نشد' });
      const allowed = current.status === 'DEDUCTED' && input.to === 'PREPARING'
        || current.status === 'PREPARING' && input.to === 'READY';
      if (!allowed) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: current.status === 'PENDING' ? 'هنوز کسر موجودی سفارش تأیید نشده است'
            : current.status === 'DEDUCTION_FAILED' ? 'خطای موجودی باید توسط مدیر بررسی شود'
            : 'گذار وضعیت مجاز نیست',
        });
      }
      const updated = await prisma.order.updateMany({
        where: { id: current.id, shopId, status: current.status },
        data: { status: input.to },
      });
      if (updated.count !== 1) throw new TRPCError({ code: 'CONFLICT', message: 'وضعیت سفارش هم‌زمان تغییر کرده است؛ بورد را تازه کنید' });
      await prisma.auditLog.create({
        data: { entityType: 'Order', entityId: current.id, userId: ctx.user.id, reason: `گذار آشپزخانه → ${input.to}`, severity: 'INFO' },
      });
      return { id: current.id, status: input.to };
    }),

  cancel: KITCHEN_GATE
    .input(z.object({ orderId: z.string().min(4).max(64), reason: z.string().max(200).optional() }))
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
      const current = await prisma.order.findFirst({ where: { id: input.orderId, shopId } });
      if (current === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'سفارش یافت نشد' });
      if (!['PENDING', 'DEDUCTED', 'DEDUCTION_FAILED', 'PREPARING'].includes(current.status)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'این سفارش قابل لغو نیست' });
      }
      const updated = await prisma.order.updateMany({
        where: { id: current.id, shopId, status: current.status },
        data: { status: 'CANCELLED', failureReason: input.reason ?? 'لغو از بورد آشپزخانه' },
      });
      if (updated.count !== 1) throw new TRPCError({ code: 'CONFLICT', message: 'وضعیت سفارش هم‌زمان تغییر کرده است؛ بورد را تازه کنید' });
      await prisma.auditLog.create({
        data: { entityType: 'Order', entityId: current.id, userId: ctx.user.id, reason: 'لغو سفارش از بورد آشپزخانه', severity: 'WARNING' },
      });
      return { id: current.id, status: 'CANCELLED' as const };
    }),
});
const posRouter = router({
  /** کاتالوگ صندوق — فقط آیتم‌های منوی همین فروشگاه */
  catalog: POS_GATE.query(async ({ ctx }) => {
    const shopId = ctx.user.shopId;
    if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
    const items = await prisma.menuItem.findMany({
      where: { shopId },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      take: 500,
    });
    return items.map((item) => ({
      id: item.id,
      nameFa: item.name,
      nameEn: item.nameEn ?? '',
      category: item.category ?? 'سایر',
      price: Number(item.price ?? 0),
      priceAmountUnit: item.priceAmountUnit,
      imageUrl: item.imageUrl ?? '',
      prepMinutes: item.prepMinutes ?? 12,
    }));
  }),

  /** ایجاد سفارش صندوق با قیمت معتبر دیتابیس؛ نوع سفارش از tableId/address مشتق می‌شود */
  create: POS_GATE
    .input(z.object({
      channel: z.enum(['dine-in', 'pickup', 'delivery']),
      tableId: z.string().trim().min(1).max(60).optional(),
      deliveryAddress: z.string().trim().min(5).max(500).optional(),
      note: z.string().trim().max(300).optional(),
      items: z.array(z.object({
        menuItemId: z.string().min(1).max(64),
        quantity: z.number().int().min(1).max(30),
        notes: z.string().trim().max(200).optional(),
      })).min(1).max(60),
    }).superRefine((value, ctx) => {
      if (value.channel === 'dine-in' && !value.tableId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['tableId'], message: 'برای سفارش حضوری شماره میز الزامی است' });
      }
      if (value.channel !== 'dine-in' && value.tableId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['tableId'], message: 'شماره میز فقط برای سفارش حضوری است' });
      }
      if (value.channel === 'delivery' && !value.deliveryAddress) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['deliveryAddress'], message: 'نشانی ارسال الزامی است' });
      }
      if (value.channel !== 'delivery' && value.deliveryAddress) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['deliveryAddress'], message: 'نشانی فقط برای سفارش ارسالی است' });
      }
    }))
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
      const ids = [...new Set(input.items.map((item) => item.menuItemId))];
      const created = await prisma.$transaction(async (tx) => {
        const menuItems = await tx.menuItem.findMany({ where: { id: { in: ids }, shopId } });
        if (menuItems.length !== ids.length) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'یک یا چند قلم منو متعلق به این فروشگاه نیست یا حذف شده است' });
        }
        if (menuItems.some((item) => item.priceAmountUnit === null)) {
          throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'واحد قیمت بعضی اقلام منو مشخص نیست؛ مدیر باید واحد واقعی هر قیمت را تعیین کند' });
        }
        const priceUnits = new Set(menuItems.map((item) => item.priceAmountUnit));
        if (priceUnits.size !== 1) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'واحد قیمت اقلام سفارش یکسان نیست' });
        }
        const orderAmountUnit = menuItems[0].priceAmountUnit!;
        const menuById = new Map(menuItems.map((item) => [item.id, item]));
        const lines = input.items.map((line) => {
          const menuItem = menuById.get(line.menuItemId)!;
          return {
            productId: menuItem.id,
            quantity: line.quantity,
            unitPrice: Math.round(Number(menuItem.price ?? 0)),
            discount: 0,
            notes: line.notes || input.note || null,
          };
        });
        let saleSnapshot;
        try {
          saleSnapshot = buildSaleLineSnapshots(lines);
        } catch {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'مبالغ اقلام سفارش معتبر یا در محدوده مجاز نیستند' });
        }
        const { subtotal, tax, total } = saleSnapshot;
        const activeShift = await tx.shift.findFirst({
          where: { cashierId: ctx.user.id, shopId, status: 'OPEN' },
          orderBy: { openedAt: 'desc' },
          select: { id: true },
        });
        const order = await tx.order.create({
          data: {
            shopId,
            shiftId: activeShift?.id ?? null,
            tableId: input.channel === 'dine-in' ? input.tableId! : null,
            deliveryAddress: input.channel === 'delivery' ? input.deliveryAddress! : null,
            status: 'PENDING',
            paymentStatus: 'UNPAID',
            amountUnit: orderAmountUnit,
            currencyCode: 'IRR',
            subtotal,
            tax,
            total,
            items: { create: saleSnapshot.lines.map((line) => ({ ...line, menuItemId: line.productId })) },
          },
          include: { items: true },
        });
        await tx.auditLog.create({
          data: {
            entityType: 'Order',
            entityId: order.id,
            userId: ctx.user.id,
            reason: `ثبت سفارش صندوق — ${input.channel} — ${lines.length} قلم`,
            severity: 'INFO',
          },
        });
        return { order, lines };
      });

      // یک job برای تمام اقلام سفارش؛ Worker همهٔ رسپی‌ها را در یک تراکنش کسر می‌کند.
      const kitchen = await prisma.warehouse.findFirst({ where: { shopId, locationType: 'kitchen' } });
      if (!kitchen) {
        await prisma.order.updateMany({
          where: { id: created.order.id, shopId, status: 'PENDING' },
          data: { status: 'DEDUCTION_FAILED', failureReason: 'انبار آشپزخانه برای این فروشگاه تعریف نشده است' },
        });
      } else {
        try {
          await getInventoryQueue().add('deduct-stock', {
            items: created.lines.map((line) => ({ menuItemId: line.productId, quantityOrdered: line.quantity })),
            kitchenWarehouseId: kitchen.id,
            referenceId: created.order.id,
            shopId,
          }, {
            jobId: `order-${created.order.id}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: { age: 3600, count: 1000 },
            removeOnFail: { age: 86400, count: 5000 },
          });
        } catch {
          await prisma.order.updateMany({
            where: { id: created.order.id, shopId, status: 'PENDING' },
            data: { status: 'DEDUCTION_FAILED', failureReason: 'ارسال درخواست کسر موجودی به صف ناموفق بود' },
          });
        }
      }
      return {
        orderId: created.order.id,
        subtotal: Number(created.order.subtotal),
        tax: Number(created.order.tax),
        total: Number(created.order.total),
      };
    }),

  /** سفارش‌های فعال صندوق — فقط سفارش‌های متعلق به فروشگاه کاربر */
  list: POS_GATE.query(async ({ ctx }) => {
    const shopId = ctx.user.shopId;
    if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
    const [orders, accountingSettings] = await Promise.all([
      prisma.order.findMany({
        where: { shopId, status: { in: ['PENDING', 'DEDUCTED', 'PREPARING', 'READY'] } },
        orderBy: { createdAt: 'desc' },
        include: { items: true },
        take: 60,
      }),
      prisma.shopAccountingSettings.findUnique({
        where: { shopId },
        select: { defaultAmountUnit: true },
      }),
    ]);
    const names = await menuNameMap([...new Set(orders.flatMap((o) => o.items.map((i) => i.productId)))]);
    return orders.map((o) => {
      const displayAmountUnit = o.amountUnit === null
        ? null
        : accountingSettings?.defaultAmountUnit ?? o.amountUnit;
      const display = (amount: number) =>
        convertAmountUnitForDisplay(amount, o.amountUnit, displayAmountUnit ?? 'RIAL') ?? amount;
      return {
        id: o.id,
        code: '#' + o.id.slice(0, 4).toUpperCase(),
        status: o.status === 'DEDUCTED' ? 'PENDING' : o.status,
        paymentStatus: o.paymentStatus,
        amountUnit: o.amountUnit,
        displayAmountUnit,
        subtotal: Number(o.subtotal),
        tax: Number(o.tax),
        total: Number(o.total),
        displaySubtotal: display(Number(o.subtotal)),
        displayTax: display(Number(o.tax)),
        displayTotal: display(Number(o.total)),
        createdAtISO: o.createdAt.toISOString(),
        lines: o.items.map((i) => ({
          productId: i.productId,
          nameFa: names.get(i.productId)?.fa ?? i.productId,
          nameEn: names.get(i.productId)?.en ?? '',
          quantity: i.quantity,
          unitPrice: Number(i.unitPrice),
          notes: i.notes ?? undefined,
        })),
        displayLines: o.items.map((i) => ({
          productId: i.productId,
          unitPrice: display(Number(i.unitPrice)),
        })),
        tableLabel: o.tableId ?? undefined,
      };
    });
  }),

  /** تسویه نقدی/کارت‌خوان — مالکیت شعبه و تغییر وضعیت در یک تراکنش */
  markPaid: POS_GATE
    .input(
      z.object({
        orderId: z.string().min(4).max(64),
        method: z.enum(['cash', 'terminal', 'online']),
        rrn: z.string().max(40).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
      return prisma.$transaction(async (tx) => {
        const order = await tx.order.findFirst({ where: { id: input.orderId, shopId } });
        if (order === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'سفارش یافت نشد' });
        if (order.paymentStatus === 'PAID') return { id: order.id, paymentStatus: 'PAID' as const };
        if (order.status === 'CANCELLED') {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'سفارش لغوشده قابل تسویه نیست' });
        }
        if (input.method !== 'cash' || input.rrn) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'ثبت پرداخت کارتی/آنلاین تا اتصال و تأیید واقعی سرویس پرداخت غیرفعال است' });
        }
        const changed = await tx.order.updateMany({
          where: { id: order.id, shopId, paymentStatus: 'UNPAID' },
          data: { paymentStatus: 'PAID' },
        });
        if (changed.count !== 1) {
          throw new TRPCError({ code: 'CONFLICT', message: 'وضعیت پرداخت سفارش تغییر کرده است؛ دوباره بررسی کنید' });
        }
        await tx.auditLog.create({
          data: {
            entityType: 'Order',
            entityId: order.id,
            userId: ctx.user.id,
            reason: `تسویه صندوق (${input.method})${input.rrn ? ' — RRN ' + input.rrn : ''}`,
            severity: 'INFO',
          },
        });
        return { id: order.id, paymentStatus: 'PAID' as const };
      });
    }),

  /** تخفیف دستی — محدود به فروشگاه، سفارش تسویه‌نشده و ثبت اتمیک لاگ */
  discount: POS_GATE
    .input(z.object({ orderId: z.string().min(4).max(64), amount: z.number().positive() }))
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
      return prisma.$transaction(async (tx) => {
        const order = await tx.order.findFirst({ where: { id: input.orderId, shopId } });
        if (order === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'سفارش یافت نشد' });
        if (order.paymentStatus === 'PAID' || order.status === 'CANCELLED' || order.status === 'COMPLETED') {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'برای سفارش تسویه‌شده، تکمیل‌شده یا لغوشده تخفیف قابل اعمال نیست' });
        }
        const subtotal = Number(order.subtotal);
        if (input.amount > subtotal) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'تخفیف نمی‌تواند از مبلغ سفارش بیشتر شود' });
        }
        const newSubtotal = subtotal - Math.round(input.amount);
        const newTax = Math.round(newSubtotal * 0.09);
        const updated = await tx.order.updateMany({
          where: { id: order.id, shopId, paymentStatus: 'UNPAID' },
          data: { subtotal: newSubtotal, tax: newTax, total: newSubtotal + newTax },
        });
        if (updated.count !== 1) {
          throw new TRPCError({ code: 'CONFLICT', message: 'وضعیت سفارش تغییر کرده است؛ دوباره تلاش کنید' });
        }
        await tx.auditLog.create({
          data: {
            entityType: 'Order',
            entityId: order.id,
            userId: ctx.user.id,
            reason: `تخفیف دستی ${Math.round(input.amount)} تومان`,
            severity: 'WARNING',
          },
        });
        return { id: order.id, subtotal: newSubtotal, tax: newTax, total: newSubtotal + newTax };
      });
    }),

  /** نهایی‌سازی — فقط سفارش READY متعلق به همین فروشگاه */
  finalize: POS_GATE
    .input(z.object({ orderId: z.string().min(4).max(64) }))
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'حساب کاربری به فروشگاه متصل نیست' });
      return prisma.$transaction(async (tx) => {
        const order = await tx.order.findFirst({ where: { id: input.orderId, shopId } });
        if (order === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'سفارش یافت نشد' });
        if (order.status !== 'READY') {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'فقط سفارش آماده نهایی می‌شود' });
        }
        const changed = await tx.order.updateMany({
          where: { id: order.id, shopId, status: 'READY' },
          data: { status: 'COMPLETED' },
        });
        if (changed.count !== 1) {
          throw new TRPCError({ code: 'CONFLICT', message: 'وضعیت سفارش تغییر کرده است؛ دوباره بررسی کنید' });
        }
        await tx.auditLog.create({
          data: {
            entityType: 'Order',
            entityId: order.id,
            userId: ctx.user.id,
            reason: 'نهایی‌سازی سفارش از صندوق',
            severity: 'INFO',
          },
        });
        return { id: order.id, status: 'COMPLETED' as const };
      });
    }),

  /** شیفت صندوق — بازکردن (حداکثر یک شیفت باز برای هر صندوقدار) */
  shiftOpen: POS_GATE
    .input(z.object({ openingFloat: z.number().int().nonnegative().safe(), amountUnit: z.nativeEnum(AmountUnit) }))
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'کاربر به فروشگاه معتبری متصل نیست' });
      const open = await prisma.shift.findFirst({ where: { shopId, status: 'OPEN', cashierId: ctx.user.id } });
      if (open !== null) return { id: open.id, status: 'OPEN', amountUnit: open.amountUnit };
      let openingFloatRial: number;
      try {
        openingFloatRial = toCanonicalRial(input.openingFloat, input.amountUnit);
      } catch {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'مبلغ موجودی اولیه معتبر نیست یا از محدوده مجاز خارج است' });
      }
      const created = await prisma.shift.create({
        data: { shopId, cashierId: ctx.user.id, status: 'OPEN', amountUnit: input.amountUnit, openingFloat: openingFloatRial },
      });
      return { id: created.id, status: created.status };
    }),

  shiftClose: POS_GATE
    .input(z.object({ shiftId: z.string().min(4).max(64), closingFloat: z.number().int().nonnegative().safe(), amountUnit: z.nativeEnum(AmountUnit) }))
    .mutation(async ({ input, ctx }) => {
      const shopId = ctx.user.shopId;
      if (!shopId) throw new TRPCError({ code: 'FORBIDDEN', message: 'کاربر به فروشگاه معتبری متصل نیست' });
      const existing = await prisma.shift.findFirst({ where: { id: input.shiftId, shopId, cashierId: ctx.user.id } });
      if (existing === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'شیفت یافت نشد' });
      if (existing.status !== 'OPEN') throw new TRPCError({ code: 'BAD_REQUEST', message: 'این شیفت بسته شده است' });
      if (existing.amountUnit === null) {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'واحد مبلغ این شیفت قدیمی مشخص نیست؛ ابتدا باید واحد آن بررسی و تعیین شود' });
      }
      if (existing.amountUnit !== input.amountUnit) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'واحد مبلغ شمارش‌شده باید با واحد ثبت‌شده هنگام شروع شیفت یکسان باشد' });
      }
      let closingFloatRial: number;
      try {
        closingFloatRial = toCanonicalRial(input.closingFloat, input.amountUnit);
      } catch {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'مبلغ شمارش‌شده معتبر نیست یا از محدوده مجاز خارج است' });
      }
      const closed = await prisma.shift.update({
        where: { id: existing.id, shopId },
        data: { status: 'CLOSED', closingFloat: closingFloatRial, closedAt: new Date() },
      });
      return { id: closed.id, status: closed.status };
    }),
});

export const aramRouter = router({
  // ═══════════ نظرات و امتیازها (غذا · سفارش · ارسال · پشتیبانی) ═══════════
  ratings: router({
    submit: publicProcedure
      .input(
        z.object({
          targetType: z.nativeEnum(RatingTargetType),
          targetId: z.string().min(1),
          stars: z.number().int().min(1).max(5),
          comment: z.string().max(600).optional(),
          name: z.string().max(80).optional(),
          phone: PHONE.optional(),
          orderId: z.string().optional(),
        })
      )
      .mutation(async ({ input }) => {
        // ضد اسپم: همان شماره + همان هدف → ویرایش نظر قبلی
        const existing = input.phone
          ? await prisma.rating.findFirst({
              where: { targetType: input.targetType, targetId: input.targetId, phone: input.phone },
            })
          : null;
        const row = existing
          ? await prisma.rating.update({
              where: { id: existing.id },
              data: { stars: input.stars, comment: input.comment ?? null, name: input.name ?? null },
            })
          : await prisma.rating.create({ data: { ...input, comment: input.comment ?? null } });

        // هدیه امتیاز به اعضای باشگاه برای نظر درباره غذا
        let bonus = 0;
        if (input.phone && input.targetType === 'MENU_ITEM' && !existing) {
          bonus = 5;
          await awardPoints(input.phone, bonus, 'REVIEW_BONUS', undefined, 'هدیه ثبت نظر').catch(() => null);
        }
        return { ok: true as const, id: row.id, bonusPoints: bonus };
      }),

    /** میانگین و تعداد برای یک دسته از اهداف — کارت‌های منو و صفحه فروشگاه */
    summary: publicProcedure
      .input(z.object({ targetType: z.nativeEnum(RatingTargetType), targetIds: z.array(z.string()).max(200) }))
      .query(async ({ input }) => {
        if (input.targetIds.length === 0) return [];
        const rows = await prisma.rating.groupBy({
          by: ['targetId'],
          where: { targetType: input.targetType, targetId: { in: input.targetIds }, status: 'APPROVED' },
          _avg: { stars: true },
          _count: { _all: true },
        });
        return rows.map((r) => ({
          targetId: r.targetId,
          avg: Math.round((r._avg.stars ?? 0) * 10) / 10,
          count: r._count._all,
        }));
      }),

    /** دیوار نظرات — آخرین نظرهای ثبت‌شده */
    latest: publicProcedure
      .input(z.object({ targetType: z.nativeEnum(RatingTargetType).optional(), limit: z.number().int().min(1).max(30).default(12) }))
      .query(async ({ input }) => {
        const rows = await prisma.rating.findMany({
          where: input.targetType ? { targetType: input.targetType, status: 'APPROVED' as const } : { status: 'APPROVED' as const },
          orderBy: { createdAt: 'desc' },
          take: input.limit,
        });
        return rows;
      }),
  }),

  // ═══════════ باشگاه مشتریان ویژه آرام ═══════════
  club: router({
    /** ثبت‌نام → شماره اشتراک + کارت عضویت */
    register: publicProcedure
      .input(z.object({ name: z.string().min(2).max(60), phone: PHONE }))
      .mutation(async ({ input }) => {
        let customer = await prisma.customer.findFirst({ where: { phone: input.phone } });
        if (!customer) {
          customer = await prisma.customer.create({
            data: {
              name: input.name,
              phone: input.phone,
              referralCode: `ARAM-${randomCode(6)}`,
            },
          });
        }
        const active = await prisma.vipSubscription.findFirst({
          where: { customerId: customer.id, active: true, expiresAt: { gt: new Date() } },
        });
        if (!active) {
          await prisma.vipSubscription.create({
            data: {
              customerId: customer.id,
              plan: 'GOLD' as CustomerTier,
              subscriptionNo: `ARAM-1405-${randomCode(6)}`,
              pricePaid: 0,
              expiresAt: nextYear(),
            },
          });
        }
        return clubStatus(input.phone);
      }),

    /** وضعیت کارت عضویت: امتیاز، سطح، اشتراک، تراکنش‌ها */
    status: publicProcedure.input(z.object({ phone: PHONE })).query(({ input }) => clubStatus(input.phone)),

    /** ثبت سفارش → امتیاز وفاداری (۱ امتیاز به ازای هر ۱۰ هزار تومان) */
    earn: publicProcedure
      .input(z.object({ phone: PHONE, orderId: z.string(), amount: z.number().min(0) }))
      .mutation(async ({ input }) => {
        const dup = await prisma.loyaltyTransaction.findFirst({ where: { orderId: input.orderId, type: 'EARN' } });
        if (dup) return { ok: true as const, points: 0, duplicate: true };
        const points = Math.floor(input.amount / 10_000);
        if (points <= 0) return { ok: true as const, points: 0 };
        await awardPoints(input.phone, points, 'EARN', input.orderId, 'امتیاز سفارش آنلاین');
        return { ok: true as const, points };
      }),

    /** گردونه شانس هفتگی — هر شماره، هر هفته یک چرخش */
    spin: publicProcedure
      .input(z.object({ phone: PHONE, name: z.string().max(60).optional() }))
      .mutation(async ({ input }) => {
        const wk = weekKey();
        const already = await prisma.contestEntry.findUnique({
          where: { phone_weekKey: { phone: input.phone, weekKey: wk } },
        });
        if (already) {
          return { ok: true as const, alreadySpun: true as const, prize: already.prize ?? 'امتیاز ۱۰', won: already.won };
        }

        // جدول جوایز وزن‌دار
        const wheel = Math.random() * 100;
        let prize: string;
        let points = 0;
        let won = false;
        if (wheel < 40) { prize = '۱۰ امتیاز وفاداری'; points = 10; }
        else if (wheel < 70) { prize = '۲۵ امتیاز وفاداری'; points = 25; }
        else if (wheel < 85) { prize = '۵۰ امتیاز وفاداری'; points = 50; }
        else if (wheel < 95) {
          prize = 'کد تخفیف ۱۵٪ هفتگی';
          won = true;
          const code = `ARAM-LUCK-${randomCode(4)}`;
          await prisma.coupon.create({
            data: {
              code,
              title: 'جایزه گردونه هفتگی',
              percentOff: 15,
              maxDiscount: 80_000,
              minOrder: 150_000,
              vipOnly: false,
              expiresAt: new Date(Date.now() + 7 * 86_400_000),
              usageLimit: 1,
            },
          }).catch(() => null);
        } else {
          prize = 'جایزه بزرگ: شام دو نفره رایگان';
          points = 100;
          won = true;
        }

        await prisma.contestEntry.create({
          data: { phone: input.phone, name: input.name ?? null, weekKey: wk, prize, won },
        });
        if (points > 0) await awardPoints(input.phone, points, 'EARN', undefined, `قرعه‌کشی ${wk}`).catch(() => null);
        return { ok: true as const, alreadySpun: false as const, prize, won, points };
      }),

    /** کوپن‌های فعال برای ویترین باشگاه */
    coupons: publicProcedure.query(async () => {
      return prisma.coupon.findMany({
        where: { active: true, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        take: 12,
      });
    }),

    /** اعتبارسنجی + مصرف کوپن در سبد خرید */
    applyCoupon: publicProcedure
      .input(z.object({ code: z.string().min(3).max(40), phone: PHONE.optional(), subtotal: z.number().min(0) }))
      .mutation(async ({ input }) => {
        const code = input.code.trim().toUpperCase();
        const coupon = await prisma.coupon.findUnique({ where: { code } });
        if (!coupon || !coupon.active) throw new TRPCError({ code: 'NOT_FOUND', message: 'کد تخفیف یافت نشد' });
        if (coupon.expiresAt < new Date()) throw new TRPCError({ code: 'BAD_REQUEST', message: 'این کد منقضی شده است' });
        if (coupon.usedCount >= coupon.usageLimit) throw new TRPCError({ code: 'BAD_REQUEST', message: 'ظرفیت این کد پر شده است' });
        if (input.subtotal < Number(coupon.minOrder)) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: `حداقل سفارش برای این کد ${Number(coupon.minOrder).toLocaleString('fa-IR')} تومان است` });
        }
        if (coupon.vipOnly) {
          if (!input.phone) throw new TRPCError({ code: 'FORBIDDEN', message: 'این کد مخصوص اعضای باشگاه آرام است' });
          const member = await prisma.vipSubscription.findFirst({
            where: { active: true, expiresAt: { gt: new Date() }, customer: { phone: input.phone } },
          });
          if (!member) throw new TRPCError({ code: 'FORBIDDEN', message: 'این کد مخصوص اعضای باشگاه آرام است' });
        }
        const raw = (input.subtotal * coupon.percentOff) / 100;
        const discount = coupon.maxDiscount ? Math.min(raw, Number(coupon.maxDiscount)) : raw;
        await prisma.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
        if (input.phone) {
          await prisma.couponRedemption.create({
            data: { couponId: coupon.id, phone: input.phone, discount },
          }).catch(() => null);
        }
        return { ok: true as const, code: coupon.code, title: coupon.title, percentOff: coupon.percentOff, discount };
      }),
  }),

  // ═══════════ پشتیبانی مشتریان ═══════════
  support: router({
    create: publicProcedure
      .input(
        z.object({
          name: z.string().max(60).optional(),
          phone: PHONE.optional(),
          subject: z.string().min(2).max(120),
          message: z.string().min(3).max(2000),
          orderRef: z.string().max(60).optional(),
          channel: z.enum(['WEB', 'PHONE', 'STORE']).default('WEB'),
        })
      )
      .mutation(async ({ input }) => {
        const ticket = await prisma.supportTicket.create({ data: input });
        return { ok: true as const, id: ticket.id };
      }),

    myTickets: publicProcedure.input(z.object({ phone: PHONE })).query(async ({ input }) => {
      return prisma.supportTicket.findMany({
        where: { phone: input.phone },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { replies: { orderBy: { createdAt: 'asc' } } },
      });
    }),

    reply: publicProcedure
      .input(z.object({ ticketId: z.string(), body: z.string().min(1).max(1000), author: z.enum(['STAFF', 'CUSTOMER']).default('CUSTOMER') }))
      .mutation(async ({ input }) => {
        await prisma.ticketReply.create({
          data: { ticketId: input.ticketId, body: input.body, author: input.author },
        });
        if (input.author === 'CUSTOMER') {
          await prisma.supportTicket.update({ where: { id: input.ticketId }, data: { status: 'OPEN' } }).catch(() => null);
        }
        return { ok: true as const };
      }),

    rate: publicProcedure
      .input(z.object({ ticketId: z.string(), stars: z.number().int().min(1).max(5), note: z.string().max(300).optional() }))
      .mutation(async ({ input }) => {
        const ticket = await prisma.supportTicket.findUnique({ where: { id: input.ticketId } });
        if (!ticket) throw new TRPCError({ code: 'NOT_FOUND', message: 'تیکت یافت نشد' });
        if (ticket.status !== 'RESOLVED') throw new TRPCError({ code: 'BAD_REQUEST', message: 'ابتدا باید تیکت حل شود' });
        await prisma.supportTicket.update({
          where: { id: input.ticketId },
          data: { rating: input.stars, ratingNote: input.note ?? null },
        });
        await prisma.rating.create({
          data: {
            targetType: 'SUPPORT' as RatingTargetType,
            targetId: input.ticketId,
            stars: input.stars,
            comment: input.note ?? null,
            phone: ticket.phone,
            name: ticket.name,
          },
        }).catch(() => null);
        return { ok: true as const };
      }),

    // ── سمت کارکنان ──
    inbox: READ_PERM.query(async () => {
      return prisma.supportTicket.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 50,
        include: { replies: { orderBy: { createdAt: 'asc' } } },
      });
    }),

    staffReply: WRITE_PERM
      .input(z.object({ ticketId: z.string(), body: z.string().min(1).max(1000) }))
      .mutation(async ({ input }) => {
        await prisma.ticketReply.create({ data: { ticketId: input.ticketId, body: input.body, author: 'STAFF' } });
        await prisma.supportTicket.update({ where: { id: input.ticketId }, data: { status: 'IN_PROGRESS' } });
        return { ok: true as const };
      }),

    resolve: WRITE_PERM.input(z.object({ ticketId: z.string() })).mutation(async ({ input }) => {
      await prisma.supportTicket.update({ where: { id: input.ticketId }, data: { status: 'RESOLVED' as TicketState } });
      return { ok: true as const };
    }),
  }),

  // ═══════════ مدیریت پرسنل + لاگ ورود ═══════════
  staff: router({
    list: MANAGE_USERS.query(async () => {
      const users = await prisma.user.findMany({
        where: { role: { not: 'CUSTOMER' } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, mobile: true, name: true, role: true, createdAt: true, warehouseIds: true, sections: true, sectionsManaged: true, active: true },
      });
      const lastLogins = await prisma.loginAudit.findMany({
        where: { ok: true },
        orderBy: { createdAt: 'desc' },
        distinct: ['email'],
        take: 100,
        select: { email: true, createdAt: true, ip: true },
      });
      const lastMap = new Map(lastLogins.map((l) => [l.email, l.createdAt]));
      return users.map((u) => ({ ...u, lastLoginAt: lastMap.get(u.mobile ?? u.email) ?? lastMap.get(u.email) ?? null }));
    }),

    /** ساخت اکانت هر نقش با شماره موبایل + رمز — یوزرنیم همان شماره است. */
    create: MANAGE_USERS
      .input(
        z.object({
          mobile: z.string().min(4),
          name: z.string().min(2).max(60),
          password: z.string().min(8, 'رمز حداقل ۸ کاراکتر'),
          role: z.enum(['CASHIER', 'WAITER', 'KITCHEN', 'SUPPORT', 'INVENTORY_MANAGER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN']),
        })
      )
      .mutation(async ({ input }) => {
        const mobile = toEnDigits(input.mobile).replace(/\D/g, '');
        if (!/^09\d{9}$/.test(mobile)) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود' });
        }
        const exists = await prisma.user.findUnique({ where: { mobile } });
        if (exists) throw new TRPCError({ code: 'CONFLICT', message: 'این شماره قبلاً ثبت شده است' });
        const user = await prisma.user.create({
          data: {
            email: `${mobile}@mobile.aram.local`,
            mobile,
            name: input.name,
            role: input.role,
            passwordHash: await hash(input.password),
          },
        });
        await prisma.auditLog.create({
          data: { entityType: 'USER', entityId: user.id, userId: mobile, reason: 'STAFF_CREATED', severity: 'INFO' },
        }).catch(() => null);
        return { ok: true as const, id: user.id, mobile: user.mobile };
      }),

    resetPassword: MANAGE_USERS
      .input(z.object({ userId: z.string(), newPassword: z.string().min(8) }))
      .mutation(async ({ input }) => {
        await prisma.user.update({
          where: { id: input.userId },
          data: { passwordHash: await hash(input.newPassword), tokenVersion: { increment: 1 } },
        });
        await prisma.auditLog.create({
          data: { entityType: 'USER', entityId: input.userId, reason: 'STAFF_PASSWORD_RESET', severity: 'NOTICE' },
        }).catch(() => null);
        return { ok: true as const };
      }),

    /** ویرایش نام/شمارهٔ همکار — برای اصلاح اشتباه تایپی شماره هنگام استخدام */
    update: MANAGE_USERS
      .input(
        z.object({
          userId: z.string().min(4).max(64),
          name: z.string().min(2).max(60).optional(),
          mobile: z.string().min(4).max(20).optional(),
        }),
      )
      .mutation(async ({ input }) => {
        const target = await prisma.user.findUnique({ where: { id: input.userId }, select: { id: true, mobile: true, email: true } });
        if (target === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر یافت نشد' });
        const data: { name?: string; mobile?: string } = {};
        if (input.name !== undefined) data.name = input.name.trim();
        if (input.mobile !== undefined && input.mobile.trim() !== (target.mobile ?? '')) {
          const mobile = toEnDigits(input.mobile).replace(/\D/g, '');
          if (!/^09\d{9}$/.test(mobile)) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود' });
          }
          const taken = await prisma.user.findFirst({ where: { mobile, id: { not: target.id } }, select: { id: true } });
          if (taken !== null) throw new TRPCError({ code: 'CONFLICT', message: 'این شماره قبلاً برای کاربر دیگری ثبت شده است' });
          data.mobile = mobile;
        }
        if (Object.keys(data).length === 0) return { ok: true as const, mobile: target.mobile, name: undefined as string | null | undefined };
        const updated = await prisma.user.update({ where: { id: target.id }, data });
        await prisma.auditLog.create({
          data: { entityType: 'USER', entityId: target.id, userId: target.mobile ?? target.email, reason: 'STAFF_UPDATED', severity: 'NOTICE' },
        }).catch(() => null);
        return { ok: true as const, mobile: updated.mobile, name: updated.name };
      }),

    /** حذف قطعی کاربر (همکار یا مشتری) — سشن‌ها کسکید حذف می‌شوند؛ لاگ ورود و سابقهٔ سفارش‌ها می‌ماند */
    remove: MANAGE_USERS
      .input(z.object({ userId: z.string().min(4).max(64) }))
      .mutation(async ({ input, ctx }) => {
        if (ctx.user.id === input.userId) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'حذف حساب خودتان ممکن نیست' });
        }
        const target = await prisma.user.findUnique({
          where: { id: input.userId },
          select: { id: true, mobile: true, email: true, name: true, role: true, active: true },
        });
        if (target === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر یافت نشد' });
        const ownsShop = await prisma.shop.findFirst({ where: { ownerId: target.id }, select: { id: true } });
        if (ownsShop !== null) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'این کاربر مالک یک فروشگاه است و حذف آن ممکن نیست' });
        }
        if (['ADMIN', 'SUPER_ADMIN', 'MANAGER'].includes(target.role)) {
          const otherManagers = await prisma.user.count({
            where: { role: { in: ['ADMIN', 'SUPER_ADMIN', 'MANAGER'] }, active: true, id: { not: target.id } },
          });
          if (otherManagers === 0) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'آخرین مدیر قابل حذف نیست — ابتدا مدیر دیگری بسازید' });
          }
        }
        await prisma.user.delete({ where: { id: target.id } });
        await prisma.auditLog.create({
          data: { entityType: 'USER', entityId: target.id, userId: target.mobile ?? target.email, reason: 'USER_DELETED: ' + target.role, severity: 'WARNING' },
        }).catch(() => null);
        return { ok: true as const, role: target.role };
      }),

    /** فهرست مشتریان سایت (نقش CUSTOMER) — برای مدیریت و حذف */
    customers: MANAGE_USERS.query(async () => {
      const users = await prisma.user.findMany({
        where: { role: 'CUSTOMER' },
        orderBy: { createdAt: 'desc' },
        select: { id: true, mobile: true, email: true, name: true, createdAt: true, walletBalance: true, active: true },
      });
      return users.map((u) => ({ ...u, createdAt: u.createdAt.toISOString(), walletBalance: u.walletBalance.toString() }));
    }),

    /** تنظیم دسترسی بخش‌های تخصصی یک همکار (مدیر) */
    setAccess: MANAGE_USERS
      .input(
        z.object({
          userId: z.string().min(4).max(64),
          sections: z.array(z.enum(['kitchen', 'pos', 'inventory'])).max(3),
        }),
      )
      .mutation(async ({ input }) => {
        const target = await prisma.user.findUnique({ where: { id: input.userId }, select: { id: true, role: true } });
        if (target === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر یافت نشد' });
        if (['ADMIN', 'SUPER_ADMIN', 'MANAGER'].includes(target.role)) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'دسترسی مدیران همیشه کامل است' });
        }
        await prisma.user.update({
          where: { id: input.userId },
          data: { sections: input.sections, sectionsManaged: true },
        });
        await prisma.auditLog.create({
          data: { entityType: 'USER', entityId: input.userId, reason: `SECTIONS_SET: ${input.sections.join(',') || 'none'}`, severity: 'NOTICE' },
        }).catch(() => null);
        return { ok: true as const, sections: input.sections };
      }),

    /** قفل/بازگشایی حساب همکار — سشن‌ها باطل و لاگین بسته می‌شود */
    setActive: MANAGE_USERS
      .input(z.object({ userId: z.string().min(4).max(64), active: z.boolean() }))
      .mutation(async ({ input }) => {
        const target = await prisma.user.findUnique({ where: { id: input.userId }, select: { id: true, role: true } });
        if (target === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر یافت نشد' });
        if (['ADMIN', 'SUPER_ADMIN'].includes(target.role)) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'قفل حساب ادمین مجاز نیست' });
        }
        await prisma.user.update({
          where: { id: input.userId },
          data: { active: input.active, tokenVersion: { increment: 1 } },
        });
        await prisma.auditLog.create({
          data: { entityType: 'USER', entityId: input.userId, reason: input.active ? 'ACCOUNT_UNLOCKED' : 'ACCOUNT_LOCKED', severity: input.active ? 'INFO' : 'WARNING' },
        }).catch(() => null);
        return { ok: true as const, active: input.active };
      }),

    /** نظارت: آمار فعالیت + آخرین کارهای ثبت‌شدهٔ یک همکار */
    activity: MANAGE_USERS
      .input(z.object({ userId: z.string().min(4).max(64) }))
      .query(async ({ input }) => {
        const target = await prisma.user.findUnique({
          where: { id: input.userId },
          select: { id: true, mobile: true, email: true, name: true, role: true, active: true, sections: true, sectionsManaged: true },
        });
        if (target === null) throw new TRPCError({ code: 'NOT_FOUND', message: 'کاربر یافت نشد' });
        const keys = [target.id, target.mobile ?? target.email];
        const [rows, payments, discounts, kitchenMoves, logins, lastLogin] = await Promise.all([
          prisma.auditLog.findMany({ where: { userId: { in: keys } }, orderBy: { createdAt: 'desc' }, take: 15 }),
          prisma.auditLog.count({ where: { userId: { in: keys }, reason: { startsWith: 'تسویه صندوق' } } }),
          prisma.auditLog.count({ where: { userId: { in: keys }, reason: { startsWith: 'تخفیف دستی' } } }),
          prisma.auditLog.count({ where: { userId: { in: keys }, reason: { startsWith: 'گذار آشپزخانه' } } }),
          prisma.loginAudit.count({ where: { email: { in: keys }, ok: true } }),
          prisma.loginAudit.findFirst({ where: { email: { in: keys }, ok: true }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
        ]);
        return {
          user: {
            id: target.id,
            name: target.name,
            role: target.role,
            active: target.active,
            sections: target.sections,
            sectionsManaged: target.sectionsManaged,
          },
          counts: { payments, discounts, kitchenMoves, logins },
          lastLoginISO: lastLogin?.createdAt.toISOString() ?? null,
          recent: rows.map((r) => ({ id: r.id, reason: r.reason, severity: r.severity, createdAtISO: r.createdAt.toISOString() })),
        };
      }),

    /** لاگ ورود — هر تلاش موفق/ناموفق با IP و مرورگر */
    loginAudit: MANAGE_USERS
      .input(z.object({ onlyFailed: z.boolean().default(false), limit: z.number().int().min(1).max(200).default(80) }))
      .query(async ({ input }) => {
        return prisma.loginAudit.findMany({
          where: input.onlyFailed ? { ok: false } : {},
          orderBy: { createdAt: 'desc' },
          take: input.limit,
        });
      }),
  }),

  // ═══════════ انبار (نمای عملیاتی روی inventory واقعی) ═══════════
  warehouse: router({
    overview: INV_GATE.query(async () => {
      const [stocks, movements, warehouses] = await Promise.all([
        prisma.stock.findMany({
          include: { ingredient: { include: { unitOfMeasure: true } }, warehouse: true },
          take: 200,
        }),
        prisma.stockMovementLog.findMany({ orderBy: { createdAt: 'desc' }, take: 40 }),
        prisma.warehouse.findMany({ take: 10 }),
      ]);
      return {
        warehouses,
        stocks: stocks.map((s) => ({
          id: s.id,
          ingredient: s.ingredient.name,
          uom: s.ingredient.unitOfMeasure?.symbol ?? '-',
          warehouse: s.warehouse.name,
          quantity: Number(s.quantity),
          minAlert: Number(s.ingredient.minStockAlert ?? 0),
          avgCost: Number(s.avgCost),
          low: Number(s.quantity) <= Number(s.ingredient.minStockAlert ?? 0),
        })),
        movements: movements.map((m) => ({
          id: m.id,
          ingredientId: m.ingredientId,
          quantity: Number(m.quantity),
          type: m.type,
          referenceId: m.referenceId,
          createdAt: m.createdAt,
        })),
      };
    }),

    move: INV_GATE
      .input(
        z.object({
          ingredientId: z.string(),
          warehouseId: z.string(),
          quantity: z.number().positive(),
          type: z.enum(['IN', 'OUT', 'WASTE', 'TRANSFER']),
          note: z.string().max(200).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const sign = input.type === 'IN' ? 1 : -1;
        const stock = await prisma.stock.findFirst({
          where: { ingredientId: input.ingredientId, warehouseId: input.warehouseId },
        });
        if (stock) {
          await prisma.stock.update({
            where: { id: stock.id },
            data: { quantity: { increment: sign * input.quantity } },
          });
        } else if (input.type === 'IN') {
          await prisma.stock.create({
            data: {
              shopId: ctx.user.shopId ?? 'aram-main',
              ingredientId: input.ingredientId,
              warehouseId: input.warehouseId,
              quantity: input.quantity,
            },
          });
        } else {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'موجودی این ماده در این انبار صفر است' });
        }
        await prisma.stockMovementLog.create({
          data: {
            shopId: ctx.user.shopId ?? 'aram-main',
            ingredientId: input.ingredientId,
            warehouseId: input.warehouseId,
            quantity: sign * input.quantity,
            type: input.type,
            referenceId: input.note ?? null,
          },
        });
        return { ok: true as const };
      }),

    /** فهرست مواد و انبارها برای فرم ورود/خروج */
    ingredients: INV_GATE.query(async () => {
      const rows = await prisma.ingredient.findMany({
        include: { unitOfMeasure: true },
        take: 200,
        orderBy: { name: 'asc' },
      });
      const warehouses = await prisma.warehouse.findMany({ take: 10 });
      return {
        ingredients: rows.map((r) => ({ id: r.id, name: r.name, uom: r.unitOfMeasure?.symbol ?? '-' })),
        warehouses: warehouses.map((w) => ({ id: w.id, name: w.name })),
      };
    }),
  }),

  // ═══════════ فاکتور چاپ ═══════════
  receipt: router({
    byOrder: publicProcedure.input(z.object({ orderId: z.string().min(4) })).query(async ({ input }) => {
      const order = await prisma.order.findUnique({
        where: { id: input.orderId },
        include: { items: true, customer: true },
      });
      if (!order) return null;
      const names = await menuNameMap(order.items.map((i) => i.productId));
      // The shop preference controls invoice presentation only. Legacy order
      // amounts with a NULL source unit remain unknown and are never guessed.
      const accountingSettings = order.shopId
        ? await prisma.shopAccountingSettings.findUnique({
            where: { shopId: order.shopId },
            select: { defaultAmountUnit: true },
          })
        : null;
      return {
        id: order.id,
        status: order.status,
        paymentStatus: order.paymentStatus,
        amountUnit: order.amountUnit,
        displayAmountUnit: accountingSettings?.defaultAmountUnit ?? order.amountUnit,
        tableId: order.tableId,
        deliveryAddress: order.deliveryAddress,
        subtotal: Number(order.subtotal),
        tax: Number(order.tax),
        total: Number(order.total),
        createdAt: order.createdAt,
        customerName: order.customer?.name ?? null,
        customerPhone: order.customer?.phone ?? null,
        items: order.items.map((i) => ({
          name: names.get(i.productId)?.fa ?? i.productId,
          quantity: i.quantity,
          unitPrice: Number(i.unitPrice),
          notes: i.notes,
        })),
      };
    }),
  }),

  // ═══════════ داشبورد نقش‌محور (خلاصه زنده برای هر پرسنل) ═══════════
  pulse: authedProcedure.query(async ({ ctx }) => {
    const [openTickets, pendingOrders, todayOrders] = await Promise.all([
      prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
      prisma.order.count({ where: { status: { in: ['PENDING', 'PREPARING'] } } }),
      prisma.order.count({ where: { createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } } }),
    ]).catch(() => [0, 0, 0] as [number, number, number]);
    const lowStock = await prisma
      .$queryRaw<{ c: number }[]>`
        SELECT COUNT(*)::int AS c FROM "Stock" s
        JOIN "Ingredient" i ON i.id = s."ingredientId"
        WHERE s.quantity <= i."minStockAlert"
      `
      .catch(() => [{ c: 0 }]);
    return { role: ctx.user.role, openTickets, pendingOrders, todayOrders, lowStock: Number(lowStock[0]?.c ?? 0) };
  }),

  // ═══════════ فضاهای رزروپذیر (آلاچیق/تخت) — عکس و توضیح مدیریت ═══════════
  spaces: router({
    /** لیست عمومی — اگر جدول خالی بود از پیش‌فرض‌های ماژول رزرو بذر می‌شود */
    list: publicProcedure.query(async () => {
      const rows = await prisma.courtyardSpace.findMany({ orderBy: { id: 'asc' } });
      if (rows.length > 0) return rows;
      await prisma.courtyardSpace
        .createMany({
          data: SPACES_DEFAULTS.map((space) => ({
            id: space.id,
            kind: space.kind,
            nameFa: space.nameFa,
            nameEn: space.nameEn,
            descFa: space.descFa,
            descEn: space.descEn,
            capacity: space.capacity,
            photos: space.photos,
            active: true,
          })),
        })
        .catch(() => null);
      return prisma.courtyardSpace.findMany({ orderBy: { id: 'asc' } });
    }),

    /** ذخیرهٔ ویرایش‌های مدیریت (نام/توضیح/ظرفیت/فعال) */
    save: MANAGE_USERS
      .input(
        z.object({
          id: z.string().min(1),
          nameFa: z.string().min(1).max(80).optional(),
          nameEn: z.string().min(1).max(80).optional(),
          descFa: z.string().max(1200).optional(),
          descEn: z.string().max(1200).optional(),
          capacity: z.number().int().min(1).max(40).optional(),
          active: z.boolean().optional(),
        }),
      )
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        const existing = await prisma.courtyardSpace.findUnique({ where: { id } });
        if (existing === null) {
          const base = SPACES_DEFAULTS.find((space) => space.id === id);
          if (base === undefined) {
            throw new TRPCError({ code: 'NOT_FOUND', message: 'فضایی با این شناسه نیست' });
          }
          return prisma.courtyardSpace.create({
            data: {
              id,
              kind: base.kind,
              nameFa: data.nameFa ?? base.nameFa,
              nameEn: data.nameEn ?? base.nameEn,
              descFa: data.descFa ?? base.descFa,
              descEn: data.descEn ?? base.descEn,
              capacity: data.capacity ?? base.capacity,
              photos: base.photos,
              active: data.active ?? true,
            },
          });
        }
        return prisma.courtyardSpace.update({ where: { id }, data });
      }),

    /** آپلود عکس — dataUrl (base64) از فرانت؛ فایل روی public/uploads/spaces */
    addPhoto: MANAGE_USERS
      .input(
        z.object({
          id: z.string().min(1),
          dataUrl: z
            .string()
            .regex(/^data:image\/(jpeg|png|webp|gif);base64,/, 'فرمت عکس باید JPG، PNG، WebP یا GIF باشد')
            .max(4_500_000, 'عکس بیش از حد بزرگ است (حداکثر ~۳ مگابایت)'),
        }),
      )
      .mutation(async ({ input }) => {
        const space = await prisma.courtyardSpace.findUnique({ where: { id: input.id } });
        const base = space ?? SPACES_DEFAULTS.find((candidate) => candidate.id === input.id);
        if (base === null || base === undefined) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'فضایی با این شناسه نیست' });
        }
        const { ext, bytes } = decodeVerifiedImage(input.dataUrl);
        const fileName = `${input.id.replace(/[^a-z0-9-]/gi, '')}-${Date.now()}.${ext}`;
        const dir = path.join(process.cwd(), 'public', 'uploads', 'spaces');
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, fileName), bytes);
        const url = `/uploads/spaces/${fileName}`;
        const photos = [...photoList(space?.photos), url];
        const saved = await prisma.courtyardSpace.upsert({
          where: { id: input.id },
          create: {
            id: input.id,
            kind: base.kind,
            nameFa: base.nameFa,
            nameEn: base.nameEn,
            descFa: base.descFa,
            descEn: base.descEn,
            capacity: base.capacity,
            photos,
            active: true,
          },
          update: { photos },
        });
        return { url, photos: photoList(saved.photos) };
      }),

    /** حذف یک عکس از گالری فضا */
    removePhoto: MANAGE_USERS
      .input(z.object({ id: z.string().min(1), url: z.string().min(1) }))
      .mutation(async ({ input }) => {
        const space = await prisma.courtyardSpace.findUnique({ where: { id: input.id } });
        if (space === null) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'فضایی با این شناسه نیست' });
        }
        const photos = photoList(space.photos).filter((candidate) => candidate !== input.url);
        const saved = await prisma.courtyardSpace.update({ where: { id: input.id }, data: { photos } });
        if (input.url.startsWith('/uploads/spaces/')) {
          await fs.rm(path.join(process.cwd(), 'public', input.url)).catch(() => null);
        }
        return { photos: photoList(saved.photos) };
      }),
  }),

  menu: menuRouter,
  dineIn: dineInRouter,
  kitchen: kitchenRouter,
  pos: posRouter,
  media: mediaRouter,
});


/** Prisma Json → string[] (safe). */
function photoList(value: unknown): string[] {
  return Array.isArray(value) ? (value as string[]) : [];
}

export type AramRouter = typeof aramRouter;
