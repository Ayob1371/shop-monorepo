/**
 * TEMPORARY demo data — the backend catalog has no public list procedure yet.
 * After the melt, this file becomes a thin homeApi.ts wired to @api.
 * Shapes come from the central contracts layer (@contracts).
 *
 * ADMIN-READY: every item already carries imageUrl / descriptions / tags
 * exactly as the admin panel will serve them — swapping this file for the
 * catalog API changes nothing upstream. Images live in public/menu/<id>.png.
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
  {
    id: 'm1',
    category: 'starter',
    nameFa: 'میرزا قاسمی',
    nameEn: 'Mirza Ghasemi',
    price: 98000,
    prepMinutes: 12,
    imageUrl: '/menu/mirza-ghasemi.png',
    descFa: 'بادمجان دودی سرخ‌شده با سیر، رب گوجه و تخم‌مرغ — امضای شمالی ما روی میز شما.',
    descEn: 'Smoked eggplant sautéed with garlic, tomato and egg — our northern signature.',
  },
  {
    id: 'm2',
    category: 'starter',
    nameFa: 'کشک بادمجان',
    nameEn: 'Kashke Bademjan',
    price: 88000,
    msrp: 110000,
    prepMinutes: 10,
    imageUrl: '/menu/kashke-bademjan.png',
    descFa: 'بادمجان طلایی با کشک اصل، نعناع داغ و پیاز داغ — پیش‌غذای همیشگی حیاط.',
    descEn: 'Golden eggplant with whey, fried mint and caramelized onions.',
    tags: ['popular'],
  },
  {
    id: 'm3',
    category: 'main',
    nameFa: 'کباب سلطانی',
    nameEn: 'Sultani Kebab',
    price: 480000,
    msrp: 520000,
    prepMinutes: 25,
    imageUrl: '/menu/sultani-kebab.png',
    descFa: 'یک سیخ کباب برگ جگرگوشتی + یک سیخ کباب کوبیده روی برنج زعفرانی با کره — سلطانِ میز.',
    descEn: 'Filet and koobideh kebab over saffron rice with butter — the king of the table.',
    tags: ['popular'],
  },
  {
    id: 'm4',
    category: 'main',
    nameFa: 'قرمه‌سبزی',
    nameEn: 'Ghormeh Sabzi',
    price: 180000,
    prepMinutes: 20,
    imageUrl: '/menu/ghormeh-sabzi.png',
    descFa: 'خورش سبزی تازه با گوشت، لیمو عمانی و لوبیا قرمز — همان طعم خانه.',
    descEn: 'Fresh herb stew with lamb, dried lime and kidney beans — just like home.',
  },
  {
    id: 'm5',
    category: 'main',
    nameFa: 'زرشک‌پلو با مرغ',
    nameEn: 'Zereshk Polo',
    price: 210000,
    prepMinutes: 18,
    imageUrl: '/menu/zereshk-polo.png',
    descFa: 'برنج زعفرانی با زرشک پلویی و ران مرغ زعفرانی — خوشرنگ و خوش‌عطر.',
    descEn: 'Saffron rice with barberries and a saffron chicken leg.',
  },
  {
    id: 'm10',
    category: 'main',
    nameFa: 'قلیه ماهی جنوبی',
    nameEn: 'Ghalieh Mahi',
    price: 260000,
    prepMinutes: 28,
    imageUrl: '/menu/ghalieh-mahi.png',
    descFa: 'ماهی تازه با سبزی معطر، تمر هندی و فلفل — تند، خوشمزه، به سبک بوشهر.',
    descEn: 'Fresh fish in tamarind and herb sauce — spicy, Bushehr style.',
    tags: ['spicy', 'seafood', 'new'],
  },
  {
    id: 'm11',
    category: 'main',
    nameFa: 'میگو پلوی خلیج فارس',
    nameEn: 'Persian Gulf Shrimp Rice',
    price: 320000,
    prepMinutes: 22,
    imageUrl: '/menu/migoo-polo.png',
    descFa: 'میگوی تازه خلیج فارس با برنج زعفرانی و آبلیمو — طلایی و معطر.',
    descEn: 'Fresh Gulf shrimp over saffron rice with lime — golden and fragrant.',
    tags: ['seafood'],
  },
  {
    id: 'm6',
    category: 'dessert',
    nameFa: 'شله‌زرد',
    nameEn: 'Sholeh Zard',
    price: 75000,
    prepMinutes: 5,
    imageUrl: '/menu/sholeh-zard.png',
    descFa: 'دسر زعفرانی با دارچین، پسته و بادام — شیرینیِ دل‌نشین پایان سفره.',
    descEn: 'Saffron rice pudding with cinnamon, pistachio and almond.',
    tags: ['vegan'],
  },
  {
    id: 'm7',
    category: 'dessert',
    nameFa: 'فرنی',
    nameEn: 'Ferni',
    price: 60000,
    prepMinutes: 5,
    imageUrl: '/menu/ferni.png',
    descFa: 'فرنی گلاب با پسته‌ی خردشده — لطیف و خنک.',
    descEn: 'Rosewater rice pudding topped with crushed pistachios.',
  },
  {
    id: 'm12',
    category: 'dessert',
    nameFa: 'مسقطی بوشهری',
    nameEn: 'Bushehri Moscati',
    price: 85000,
    prepMinutes: 6,
    imageUrl: '/menu/moscati.png',
    descFa: 'حلای زعفرانی لطیف به سبک بوشهر — شیرینی سنتی جنوب روی سفره شما.',
    descEn: 'Silky saffron halva, Bushehr style — the south on a spoon.',
    tags: ['new'],
  },
  {
    id: 'm8',
    category: 'drink',
    nameFa: 'دوغ سنتی',
    nameEn: 'Traditional Doogh',
    price: 35000,
    prepMinutes: 2,
    imageUrl: '/menu/doogh.png',
    descFa: 'دوغ خانگی با نعناع خشک و یخ فراوان — همراه همیشگی کباب.',
    descEn: 'Homemade yogurt drink with dried mint, served icy.',
    tags: ['popular'],
  },
  {
    id: 'm9',
    category: 'drink',
    nameFa: 'شربت خاکشیر',
    nameEn: 'Khakshir Syrup',
    price: 30000,
    prepMinutes: 2,
    imageUrl: '/menu/khakshir.png',
    descFa: 'شربت خاکشیر با گل محمدی و یخ — خنک و خوش‌رنگ.',
    descEn: 'Fennel-flower sherbet with rose petals, served cold.',
    tags: ['vegan'],
  },
];

