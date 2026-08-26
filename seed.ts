import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // استفاده از ID ثابت برای رفع خطای WhereUniqueInput در upsert
  const kg = await prisma.unitOfMeasure.upsert({
    where: { id: 'uom_kg_seed' },
    update: {},
    create: { id: 'uom_kg_seed', name: 'Kilogram', symbol: 'kg', allowDecimal: true },
  });

  const chicken = await prisma.ingredient.upsert({
    where: { id: 'ing_chicken_seed' },
    update: {},
    create: {
      shopId: "seed-shop-id",
      id: 'ing_chicken_seed',
      name: 'Chicken Breast',
      unitOfMeasureId: kg.id,
      minStockAlert: 2.0,
    },
  });

  const menuItem = await prisma.menuItem.upsert({
    where: { id: 'menu_chicken_seed' },
    update: {},
    create: { id: 'menu_chicken_seed', name: 'Grilled Chicken', price: 15.99 },
  });

  await prisma.recipe.upsert({
    where: { menuItemId: menuItem.id },
    update: {},
    create: {
      menuItemId: menuItem.id,
      preparationTime: 20,
      ingredients: {
        create: {
          ingredientId: chicken.id,
          quantity: 0.5,
          unit: 'kg',
        },
      },
    },
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
