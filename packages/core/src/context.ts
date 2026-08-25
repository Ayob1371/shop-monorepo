// Workspace Internal Imports
import { prisma } from '@shop/database';

// Interfaces & Types Definition
export interface Context {
  user: {
    id: string;
    scopes: string[];
    shopId: string | null;
  };
  shop: {
    id: string;
    domain: string;
  } | null;
}

// Main Logic Implementation
export const createContext = async (opts?: { req?: Request }): Promise<Context> => {
  // ۱. استخراج دامنه از هدر درخواست (مثلاً cafe.yoursite.com)
  const host = opts?.req?.headers.get('host') || 'localhost:3000';
  const domain = host.split(':')[0]; // حذف پورت در محیط لوکال

  let shop = null;

  // ۲. جستجوی فروشگاه در دیتابیس بر اساس دامنه
  if (domain !== 'localhost') {
    shop = await prisma.shop.findUnique({
      where: { domain },
      select: { id: true, domain: true },
    });
  }

  // ۳. تزریق shopId به Context کاربر
  return {
    user: {
      id: 'mock-user-id',
      scopes: ['catalog:read', 'catalog:write', 'analytics:read'],
      shopId: shop?.id || 'mock-shop-id',
    },
    shop,
  };
};
