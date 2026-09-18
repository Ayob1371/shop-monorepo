/**
 * TEMPORARY demo data — the backend catalog has no public list procedure yet.
 * After the melt (listProducts + seed), this file is replaced by a thin
 * homeApi.ts wired to @api; nothing else in the module changes.
 */

export type CategoryId = 'starter' | 'main' | 'dessert' | 'drink';

export interface CategoryView {
  id: CategoryId;
  fa: string;
  en: string;
}

export const CATEGORIES: CategoryView[] = [
  { id: 'starter', fa: 'پیش‌غذا', en: 'Starters' },
  { id: 'main', fa: 'غذای اصلی', en: 'Main Courses' },
  { id: 'dessert', fa: 'دسر', en: 'Desserts' },
  { id: 'drink', fa: 'نوشیدنی', en: 'Drinks' },
];

export interface MenuItemView {
  id: string;
  category: CategoryId;
  name: string;
  nameEn: string;
  /** Current selling price (Toman) — cheapest variant after the melt. */
  price: number;
  /** Shown struck-through when higher than price (honest discount display). */
  msrp?: number;
  /** Minutes — a REAL field from the recipe system once the melt lands. */
  prepMinutes: number;
  /** Asymmetric-grid spotlight: renders as a full-width horizontal card. */
  featured?: boolean;
}

export const MENU_ITEMS: MenuItemView[] = [
  { id: 'm1', category: 'starter', name: 'میرزا قاسمی', nameEn: 'Mirza Ghasemi', price: 98000, prepMinutes: 12, featured: true },
  { id: 'm2', category: 'starter', name: 'کشک بادمجان', nameEn: 'Kashke Bademjan', price: 88000, msrp: 110000, prepMinutes: 10 },
  { id: 'm3', category: 'main', name: 'کباب سلطانی', nameEn: 'Sultani Kebab', price: 480000, msrp: 520000, prepMinutes: 25, featured: true },
  { id: 'm4', category: 'main', name: 'قرمه‌سبزی', nameEn: 'Ghormeh Sabzi', price: 180000, prepMinutes: 20 },
  { id: 'm5', category: 'main', name: 'زرشک‌پلو با مرغ', nameEn: 'Zereshk Polo', price: 210000, prepMinutes: 18 },
  { id: 'm6', category: 'dessert', name: 'شله‌زرد', nameEn: 'Sholeh Zard', price: 75000, prepMinutes: 5 },
  { id: 'm7', category: 'dessert', name: 'فرنی', nameEn: 'Ferni', price: 60000, prepMinutes: 5 },
  { id: 'm8', category: 'drink', name: 'دوغ سنتی', nameEn: 'Traditional Doogh', price: 35000, prepMinutes: 2 },
  { id: 'm9', category: 'drink', name: 'شربت خاکشیر', nameEn: 'Khakshir Syrup', price: 30000, prepMinutes: 2 },
];
