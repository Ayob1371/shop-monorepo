import { PrismaClient } from '@prisma/client';
import { prisma } from '@shop/database';
import { RecipeNotFoundError, InsufficientStockError } from '../domain/errors';

export class StockDeductionService {
  constructor(private readonly tx: PrismaClient | any = prisma) {}

  async executeDeduction(params: {
    menuItemId: string;
    orderQuantity: number;
    warehouseId: string;
    referenceId: string;
  }) {
    const { menuItemId, orderQuantity, warehouseId, referenceId } = params;

    const recipe = await this.tx.recipe.findUnique({
      where: { menuItemId },
      include: {
        ingredients: true,
      },
    });

    if (!recipe) {
      throw new RecipeNotFoundError('Recipe not found for menu item');
    }

    for (const r of recipe.ingredients) {
      const totalRequiredQuantity = parseFloat(r.quantity.toString()) * orderQuantity;

      // Fix: جلوگیری از منفی شدن موجودی. فقط اگر موجودی بزرگتر مساوی نیاز باشد آپدیت انجام می‌شود
      const updateResult = await this.tx.stock.updateMany({
        where: {
          ingredientId: r.ingredientId,
          warehouseId,
          quantity: { gte: totalRequiredQuantity }, // شرط بحرانی امنیتی
        },
        data: {
          quantity: { decrement: totalRequiredQuantity },
        },
      });

      // اگر رکوردی آپدیت نشود، یعنی موجودی کافی نبوده است
      if (updateResult.count === 0) {
        // Fix: اضافه کردن آرگومان‌های گمشده برای InsufficientStockError
        throw new InsufficientStockError(`Insufficient stock for ingredient ID: ${r.ingredientId}`, totalRequiredQuantity, 0);
      }

      await this.tx.stockMovementLog.create({
        data: {
          ingredientId: r.ingredientId,
          warehouseId,
          quantity: totalRequiredQuantity,
          type: 'CONSUMPTION',
          referenceId,
          sourceWarehouseId: null,
        },
      });
    }
  }
}
