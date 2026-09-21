/**
 * TEMPORARY demo data — the backend catalog has no public list procedure yet.
 * After the melt, this file becomes a thin homeApi.ts wired to @api.
 * Shapes come from the central contracts layer (@contracts).
 */
import type { CategoryContract, CategoryId, MenuItemContract } from '@contracts';

export type { CategoryId };
export type CategoryView = CategoryContract;
export type MenuItemView = MenuItemContract;

export const CATEGORIES: CategoryView[] = [
  { id: 'starter', fa: 'پیش‌غذا', en: 'Starters' },
  { id: 'main', fa: 'غذای اصلی', en: 'Main Courses' },
  { id: 'dessert', fa: 'دسر', en: 'Desserts' },
  { id: 'drink', fa: 'نوشیدنی', en: 'Drinks' },
];

export const MENU_ITEMS: MenuItemView[] = [
  { id: 'm1', category: 'starter', nameFa: 'میرزا قاسمی', nameEn: 'Mirza Ghasemi', price: 98000, prepMinutes: 12 },
  { id: 'm2', category: 'starter', nameFa: 'کشک بادمجان', nameEn: 'Kashke Bademjan', price: 88000, msrp: 110000, prepMinutes: 10 },
  { id: 'm3', category: 'main', nameFa: 'کباب سلطانی', nameEn: 'Sultani Kebab', price: 480000, msrp: 520000, prepMinutes: 25 },
  { id: 'm4', category: 'main', nameFa: 'قرمه‌سبزی', nameEn: 'Ghormeh Sabzi', price: 180000, prepMinutes: 20 },
  { id: 'm5', category: 'main', nameFa: 'زرشک‌پلو با مرغ', nameEn: 'Zereshk Polo', price: 210000, prepMinutes: 18 },
  { id: 'm6', category: 'dessert', nameFa: 'شله‌زرد', nameEn: 'Sholeh Zard', price: 75000, prepMinutes: 5 },
  { id: 'm7', category: 'dessert', nameFa: 'فرنی', nameEn: 'Ferni', price: 60000, prepMinutes: 5 },
  { id: 'm8', category: 'drink', nameFa: 'دوغ سنتی', nameEn: 'Traditional Doogh', price: 35000, prepMinutes: 2 },
  { id: 'm9', category: 'drink', nameFa: 'شربت خاکشیر', nameEn: 'Khakshir Syrup', price: 30000, prepMinutes: 2 },
];
