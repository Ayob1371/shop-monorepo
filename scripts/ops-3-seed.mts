// ops-3-seed.mts — بذر داده عملیاتی (خودکفا): منو، انبار، مواد، رسپی، دو سفارش دمو
// اجرا: cd /workspaces/shop-monorepo && set -a; . ./.env; set +a; npx tsx scripts/ops-3-seed.mts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const SHOP = 'aram-main';

// ── منوی ۱۲ آیتمی (منبع: app/_modules/home/data/menu.ts — هم‌سان با قرارداد فرانت) ──
type MenuSeed = {
  id: string; category: string; nameFa: string; nameEn: string; price: number;
  msrp?: number; prepMinutes: number; imageUrl: string; descFa: string; descEn: string; tags?: string[];
};
const MENU: MenuSeed[] = [
  { id: 'm1', category: 'starter', nameFa: 'میرزا قاسمی', nameEn: 'Mirza Ghasemi', price: 98000, prepMinutes: 12, imageUrl: '/menu/mirza-ghasemi.png', descFa: 'بادمجان دودی سرخ‌شده با سیر، رب گوجه و تخم‌مرغ — امضای شمالی ما روی میز شما.', descEn: 'Smoked eggplant sautéed with garlic, tomato and egg — our northern signature.' },
  { id: 'm2', category: 'starter', nameFa: 'کشک بادمجان', nameEn: 'Kashke Bademjan', price: 88000, msrp: 110000, prepMinutes: 10, imageUrl: '/menu/kashke-bademjan.png', descFa: 'بادمجان طلایی با کشک اصل، نعناع داغ و پیاز داغ — پیش‌غذای همیشگی حیاط.', descEn: 'Golden eggplant with whey, fried mint and caramelized onions.', tags: ['popular'] },
  { id: 'm3', category: 'main', nameFa: 'کباب سلطانی', nameEn: 'Sultani Kebab', price: 480000, msrp: 520000, prepMinutes: 25, imageUrl: '/menu/sultani-kebab.png', descFa: 'یک سیخ کباب برگ جگرگوشتی + یک سیخ کباب کوبیده روی برنج زعفرانی با کره — سلطانِ میز.', descEn: 'Filet and koobideh kebab over saffron rice with butter — the king of the table.', tags: ['popular'] },
  { id: 'm4', category: 'main', nameFa: 'قرمه‌سبزی', nameEn: 'Ghormeh Sabzi', price: 180000, prepMinutes: 20, imageUrl: '/menu/ghormeh-sabzi.png', descFa: 'خورش سبزی تازه با گوشت، لیمو عمانی و لوبیا قرمز — همان طعم خانه.', descEn: 'Fresh herb stew with lamb, dried lime and kidney beans — just like home.' },
  { id: 'm5', category: 'main', nameFa: 'زرشک‌پلو با مرغ', nameEn: 'Zereshk Polo', price: 210000, prepMinutes: 18, imageUrl: '/menu/zereshk-polo.png', descFa: 'برنج زعفرانی با زرشک پلویی و ران مرغ زعفرانی — خوشرنگ و خوش‌عطر.', descEn: 'Saffron rice with barberries and a saffron chicken leg.' },
  { id: 'm10', category: 'main', nameFa: 'قلیه ماهی جنوبی', nameEn: 'Ghalieh Mahi', price: 260000, prepMinutes: 28, imageUrl: '/menu/ghalieh-mahi.png', descFa: 'ماهی تازه با سبزی معطر، تمر هندی و فلفل — تند، خوشمزه، به سبک بوشهر.', descEn: 'Fresh fish in tamarind and herb sauce — spicy, Bushehr style.', tags: ['spicy', 'seafood', 'new'] },
  { id: 'm11', category: 'main', nameFa: 'میگو پلوی خلیج فارس', nameEn: 'Persian Gulf Shrimp Rice', price: 320000, prepMinutes: 22, imageUrl: '/menu/migoo-polo.png', descFa: 'میگوی تازه خلیج فارس با برنج زعفرانی و آبلیمو — طلایی و معطر.', descEn: 'Fresh Gulf shrimp over saffron rice with lime — golden and fragrant.', tags: ['seafood'] },
  { id: 'm6', category: 'dessert', nameFa: 'شله‌زرد', nameEn: 'Sholeh Zard', price: 75000, prepMinutes: 5, imageUrl: '/menu/sholeh-zard.png', descFa: 'دسر زعفرانی با دارچین، پسته و بادام — شیرینیِ دل‌نشین پایان سفره.', descEn: 'Saffron rice pudding with cinnamon, pistachio and almond.', tags: ['vegan'] },
  { id: 'm7', category: 'dessert', nameFa: 'فرنی', nameEn: 'Ferni', price: 60000, prepMinutes: 5, imageUrl: '/menu/ferni.png', descFa: 'فرنی گلاب با پسته‌ی خردشده — لطیف و خنک.', descEn: 'Rosewater rice pudding topped with crushed pistachios.' },
  { id: 'm12', category: 'dessert', nameFa: 'مسقطی بوشهری', nameEn: 'Bushehri Moscati', price: 85000, prepMinutes: 6, imageUrl: '/menu/moscati.png', descFa: 'حلای زعفرانی لطیف به سبک بوشهر — شیرینی سنتی جنوب روی سفره شما.', descEn: 'Silky saffron halva, Bushehr style — the south on a spoon.', tags: ['new'] },
  { id: 'm8', category: 'drink', nameFa: 'دوغ سنتی', nameEn: 'Traditional Doogh', price: 35000, prepMinutes: 2, imageUrl: '/menu/doogh.png', descFa: 'دوغ خانگی با نعناع خشک و یخ فراوان — همراه همیشگی کباب.', descEn: 'Homemade yogurt drink with dried mint, served icy.', tags: ['popular'] },
  { id: 'm9', category: 'drink', nameFa: 'شربت خاکشیر', nameEn: 'Khakshir Syrup', price: 30000, prepMinutes: 2, imageUrl: '/menu/khakshir.png', descFa: 'شربت خاکشیر با گل محمدی و یخ — خنک و خوش‌رنگ.', descEn: 'Fennel-flower sherbet with rose petals, served cold.', tags: ['vegan'] },
];

const UOM = [
  { id: 'uom-g', name: 'گرم', symbol: 'g', allowDecimal: true },
  { id: 'uom-count', name: 'عدد', symbol: 'عدد', allowDecimal: false },
  { id: 'uom-l', name: 'لیتر', symbol: 'L', allowDecimal: true },
];

const INGREDIENTS = [
  { id: 'ing-eggplant', name: 'بادمجان', uom: 'uom-g', min: 2000 },
  { id: 'ing-garlic', name: 'سیر', uom: 'uom-g', min: 500 },
  { id: 'ing-tomato', name: 'گوجه', uom: 'uom-g', min: 3000 },
  { id: 'ing-egg', name: 'تخم‌مرغ', uom: 'uom-count', min: 60 },
  { id: 'ing-rice', name: 'برنج', uom: 'uom-g', min: 10000 },
  { id: 'ing-saffron', name: 'زعفران', uom: 'uom-g', min: 50 },
  { id: 'ing-meat', name: 'گوشت گوسفندی', uom: 'uom-g', min: 5000 },
  { id: 'ing-chicken', name: 'سینه مرغ', uom: 'uom-g', min: 4000 },
  { id: 'ing-fish', name: 'فیله ماهی', uom: 'uom-g', min: 3000 },
  { id: 'ing-shrimp', name: 'میگوی خلیج فارس', uom: 'uom-g', min: 3000 },
  { id: 'ing-pistachio', name: 'پسته', uom: 'uom-g', min: 1000 },
  { id: 'ing-flour', name: 'آرد', uom: 'uom-g', min: 8000 },
  { id: 'ing-sugar', name: 'شکر', uom: 'uom-g', min: 6000 },
  { id: 'ing-yogurt', name: 'ماست و کشک', uom: 'uom-g', min: 8000 },
  { id: 'ing-dough', name: 'دوغ', uom: 'uom-l', min: 10 },
  { id: 'ing-tea', name: 'چای خشک', uom: 'uom-g', min: 800 },
  { id: 'ing-khakshir', name: 'خاکشیر', uom: 'uom-g', min: 500 },
  { id: 'ing-herb', name: 'سبزی معطر', uom: 'uom-g', min: 2000 },
  { id: 'ing-oil', name: 'روغن', uom: 'uom-l', min: 8 },
];

// رسپی دمو — id آیتم → [ماده، مقدار]
const RECIPES: Record<string, Array<[string, number]>> = {
  m1: [['ing-eggplant', 400], ['ing-garlic', 30], ['ing-tomato', 200], ['ing-egg', 3], ['ing-oil', 0.05]],
  m2: [['ing-eggplant', 500], ['ing-yogurt', 200], ['ing-herb', 20], ['ing-oil', 0.06]],
  m3: [['ing-meat', 350], ['ing-rice', 350], ['ing-saffron', 0.2], ['ing-oil', 0.06]],
  m4: [['ing-meat', 250], ['ing-herb', 120], ['ing-tomato', 100], ['ing-rice', 300], ['ing-oil', 0.06]],
  m5: [['ing-chicken', 300], ['ing-rice', 320], ['ing-saffron', 0.2], ['ing-oil', 0.05]],
  m6: [['ing-rice', 150], ['ing-sugar', 120], ['ing-saffron', 0.15], ['ing-pistachio', 20]],
  m7: [['ing-rice', 120], ['ing-sugar', 80], ['ing-pistachio', 15]],
  m8: [['ing-yogurt', 300], ['ing-herb', 10]],
  m9: [['ing-khakshir', 12], ['ing-sugar', 40]],
  m10: [['ing-fish', 300], ['ing-herb', 150], ['ing-tomato', 100], ['ing-oil', 0.08]],
  m11: [['ing-shrimp', 250], ['ing-rice', 320], ['ing-saffron', 0.2], ['ing-oil', 0.05]],
  m12: [['ing-flour', 120], ['ing-sugar', 100], ['ing-saffron', 0.12]],
};

const STOCKS: Record<string, number> = {
  'ing-eggplant': 12000, 'ing-garlic': 3000, 'ing-tomato': 20000, 'ing-egg': 400,
  'ing-rice': 80000, 'ing-saffron': 300, 'ing-meat': 40000, 'ing-chicken': 35000,
  'ing-fish': 25000, 'ing-shrimp': 20000, 'ing-pistachio': 8000, 'ing-flour': 60000,
  'ing-sugar': 45000, 'ing-yogurt': 40000, 'ing-dough': 80, 'ing-tea': 5000,
  'ing-khakshir': 3000, 'ing-herb': 15000, 'ing-oil': 60,
};

async function main() {
  console.log('== 1) منو به دیتابیس ==');
  for (const item of MENU) {
    await prisma.menuItem.upsert({
      where: { id: item.id },
      update: {
        name: item.nameFa, nameEn: item.nameEn, category: item.category,
        imageUrl: item.imageUrl, descFa: item.descFa, descEn: item.descEn,
        prepMinutes: item.prepMinutes, price: item.price, msrp: item.msrp ?? null, tags: item.tags ?? [],
      },
      create: {
        id: item.id,
        name: item.nameFa, nameEn: item.nameEn, category: item.category,
        imageUrl: item.imageUrl, descFa: item.descFa, descEn: item.descEn,
        prepMinutes: item.prepMinutes, price: item.price, msrp: item.msrp ?? null, tags: item.tags ?? [],
      },
    });
  }
  console.log('menu rows:', MENU.length);

  console.log('== 2) واحدها، انبارها، مواد، موجودی ==');
  for (const u of UOM) {
    await prisma.unitOfMeasure.upsert({ where: { id: u.id }, update: {}, create: u });
  }
  await prisma.warehouse.upsert({
    where: { id: 'wh-kitchen' },
    update: { name: 'انبار آشپزخانه مرکزی', shopId: SHOP, locationType: 'kitchen' },
    create: { id: 'wh-kitchen', name: 'انبار آشپزخانه مرکزی', shopId: SHOP, locationType: 'kitchen' },
  });
  await prisma.warehouse.upsert({
    where: { id: 'wh-bar' },
    update: { name: 'انبار بار و نوشیدنی', shopId: SHOP, locationType: 'bar' },
    create: { id: 'wh-bar', name: 'انبار بار و نوشیدنی', shopId: SHOP, locationType: 'bar' },
  });
  for (const ing of INGREDIENTS) {
    await prisma.ingredient.upsert({
      where: { id: ing.id },
      update: { name: ing.name, unitOfMeasureId: ing.uom, minStockAlert: ing.min, shopId: SHOP },
      create: { id: ing.id, name: ing.name, unitOfMeasureId: ing.uom, minStockAlert: ing.min, shopId: SHOP },
    });
    const qty = STOCKS[ing.id] ?? 5000;
    await prisma.stock.upsert({
      where: { id: 'stock-' + ing.id },
      update: { quantity: qty, shopId: SHOP, warehouseId: 'wh-kitchen' },
      create: { id: 'stock-' + ing.id, shopId: SHOP, ingredientId: ing.id, warehouseId: 'wh-kitchen', quantity: qty, avgCost: 0 },
    });
  }
  console.log('ingredients:', INGREDIENTS.length);

  console.log('== 3) رسپی هر آیتم منو ==');
  for (const [itemId, lines] of Object.entries(RECIPES)) {
    const menuItem = await prisma.menuItem.findUnique({ where: { id: itemId } });
    if (menuItem === null) continue;
    const recipe = await prisma.recipe.upsert({
      where: { menuItemId: itemId },
      update: {},
      create: { menuItemId: itemId, preparationTime: menuItem.prepMinutes ?? 12 },
    });
    let n = 0;
    for (const [ingId, qty] of lines) {
      n += 1;
      await prisma.recipeIngredient.upsert({
        where: { id: `ri-${itemId}-${n}` },
        update: { quantity: qty, ingredientId: ingId, unit: 'g' },
        create: { id: `ri-${itemId}-${n}`, recipeId: recipe.id, ingredientId: ingId, quantity: qty, unit: 'g' },
      });
    }
  }
  console.log('recipes:', Object.keys(RECIPES).length);

  console.log('== 4) دو سفارش دمو (حضوری + تحویل حضوری) ==');
  const existing = await prisma.order.count();
  if (existing === 0) {
    const sub1 = 480000 * 2 + 35000;
    await prisma.order.create({
      data: {
        tableId: 'آلاچیق ۳ (ال)',
        status: 'PENDING',
        paymentStatus: 'UNPAID',
        subtotal: sub1,
        tax: Math.round(sub1 * 0.09),
        total: sub1 + Math.round(sub1 * 0.09),
        shopId: SHOP,
        items: {
          create: [
            { productId: 'm3', quantity: 2, unitPrice: 480000, discount: 0, notes: 'بدون پیاز' },
            { productId: 'm8', quantity: 1, unitPrice: 35000, discount: 0 },
          ],
        },
      },
    });
    const sub2 = 35000 * 2;
    await prisma.order.create({
      data: {
        status: 'READY',
        paymentStatus: 'UNPAID',
        subtotal: sub2,
        tax: Math.round(sub2 * 0.09),
        total: sub2 + Math.round(sub2 * 0.09),
        shopId: SHOP,
        items: { create: [{ productId: 'm9', quantity: 2, unitPrice: 35000, discount: 0 }] },
      },
    });
    console.log('demo orders: 2');
  } else {
    console.log('orders exist:', existing, '— skip demo orders');
  }

  console.log('SEED_OK');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
