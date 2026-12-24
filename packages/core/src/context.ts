// ==========================================================
// CORE: Real Request Context — JWT + Session + Tenant resolution
// ==========================================================
// این تابع قلب امنیتی پلتفرم است: برای هر درخواست، هویت کاربر و
// فروشگاهِ میزبان را از روی توکن/دامنه استخراج می‌کند.
// جایگزین نسخه‌ی mock با user: 'mock-user-id'.
import { prisma } from '@shop/database';
import { verifyToken } from './token';
import { resolveTenantRole } from './tenant';

// Interfaces & Types Definition
export interface ContextUser {
  id: string;
  email: string;
  mobile: string | null;
  name: string | null;
  role: string;
  shopId: string | null;
  membershipId: string | null;
  membershipRole: string | null;
  warehouseIds: string[];
  tokenVersion: number;
  walletBalance: string; // Prisma.Decimal از طریق superjson رشته می‌شود
  sessionId: string;
  actorId?: string; // در صورت impersonation
}

export interface Context {
  user: ContextUser | null;
  shop: {
    id: string;
    domain: string;
  } | null;
  /** اطلاعات خام درخواست — برای لاگ ورود (IP / مرورگر) */
  reqInfo: { ip: string | null; userAgent: string | null };
}

// Helpers
/**
 * استخراج Bearer token از هدر Authorization.
 * fetchRequestHandler یک Request استاندارد Fetch API می‌دهد که headers آن
 * فقط با .get('authorization') خوانده می‌شود — این هلپر هر دو سبک را
 * به‌صورت دفاعی پشتیبانی می‌کند (برای آداپتورهای دیگر مثل Node req/res).
 */
function extractBearerToken(req: unknown): string | null {
  const headers = (req as { headers?: unknown })?.headers;
  if (!headers) return null;

  const rawValue =
    typeof (headers as Headers).get === 'function'
      ? (headers as Headers).get('authorization')
      : (headers as { authorization?: string }).authorization;

  if (!rawValue || typeof rawValue !== 'string' || !rawValue.startsWith('Bearer ')) {
    return null;
  }
  return rawValue.substring(7);
}

/**
 * تبدیل امن warehouseIds — ستون از اسکیمای جدید آرایه‌ی واقعی است؛
 * مقادیر legacy رشته‌ای JSON هم پذیرفته می‌شوند (دفاعی).
 */
function normalizeWarehouseIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string');
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string');
      }
    } catch {
      // رشته‌ی خراب → خالی
    }
  }
  return [];
}

// Main Logic Implementation
export const createContext = async (opts?: { req?: Request }): Promise<Context> => {
  // ── ۰. اطلاعات خام درخواست برای لاگ‌ها (IP / UA) ──
  const fwd = opts?.req?.headers.get('x-forwarded-for') || null;
  const reqInfo = {
    ip: fwd ? fwd.split(',')[0].trim() : (opts?.req?.headers.get('x-real-ip') || null),
    userAgent: opts?.req?.headers.get('user-agent') || null,
  };

  // ── ۱. حل مستأجر از دامنه (domain-based tenancy) ──
  const host = opts?.req?.headers.get('host') || 'localhost:3000';
  const domain = host.split(':')[0];

  let shop: Context['shop'] = null;
  if (domain !== 'localhost') {
    const found = await prisma.shop.findUnique({
      where: { domain },
      select: { id: true, domain: true, status: true },
    });
    if (found?.status === 'ACTIVE') shop = { id: found.id, domain: found.domain };
  }
  // Local development may explicitly select a shop; this is never trusted
  // until the authenticated user has an ACTIVE membership in that shop.
  if (!shop && domain === 'localhost') {
    const requestedShopId = opts?.req?.headers.get('x-active-shop-id');
    if (requestedShopId) {
      const found = await prisma.shop.findUnique({
        where: { id: requestedShopId },
        select: { id: true, domain: true },
      });
      if (found) shop = { id: found.id, domain: found.domain };
    }
  }

  // ── ۲. احراز هویت از Bearer token ──
  const token = extractBearerToken(opts?.req);
  if (!token) return { user: null, shop, reqInfo };

  try {
    const payload = await verifyToken(token);

    // ۲.۱ سشن باید زنده باشد (revoked / expired نباشد)
    const dbSession = await prisma.session.findUnique({
      where: { id: payload.sessionId },
      select: { id: true, expiresAt: true, revokedAt: true },
    });
    if (!dbSession || dbSession.revokedAt !== null || dbSession.expiresAt < new Date()) {
      return { user: null, shop, reqInfo };
    }

    // ۲.۲ کاربر باید موجود و هم‌نسخه با توکن باشد (tokenVersion → ابطال جهانی)
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        mobile: true,
        name: true,
        role: true,
        active: true,
        warehouseIds: true,
        tokenVersion: true,
        walletBalance: true,
      },
    });
    if (!user || !user.active || user.tokenVersion !== payload.tokenVersion) {
      return { user: null, shop, reqInfo };
    }

    // Resolve membership only for the explicitly resolved host/selected shop.
    // No implicit user.shops[0] fallback is permitted.
    const membership = shop
      ? await prisma.shopMembership.findUnique({
          where: { userId_shopId: { userId: user.id, shopId: shop.id } },
          select: { id: true, role: true, status: true, warehouseIds: true },
        })
      : null;
    const activeMembership = membership?.status === 'ACTIVE' ? membership : null;

    // Legacy global roles never grant tenant staff privileges. The only
    // platform-wide exception is the explicit SUPER_ADMIN role.
    const membershipRole = activeMembership?.role ?? null;
    const isPlatformAdmin = user.role === 'SUPER_ADMIN';
    const mappedRole = resolveTenantRole(membershipRole, user.role);

    return {
      user: {
        id: user.id,
        email: user.email,
        mobile: user.mobile,
        name: user.name,
        role: isPlatformAdmin ? 'SUPER_ADMIN' : mappedRole,
        shopId: activeMembership?.status === 'ACTIVE' ? shop?.id ?? null : (isPlatformAdmin ? shop?.id ?? null : null),
        membershipId: activeMembership?.id ?? null,
        membershipRole,
        warehouseIds: activeMembership
          ? normalizeWarehouseIds(activeMembership.warehouseIds)
          : (isPlatformAdmin ? normalizeWarehouseIds(user.warehouseIds) : []),
        tokenVersion: user.tokenVersion,
        walletBalance: user.walletBalance.toString(),
        sessionId: payload.sessionId,
        actorId: payload.actorId,
      },
      shop,
      reqInfo,
    };
  } catch {
    // توکن نامعتبر/منقضی/خراب → مهمان (نه خطا — الگوی درست برای publicProcedure ها)
    return { user: null, shop, reqInfo };
  }
};
