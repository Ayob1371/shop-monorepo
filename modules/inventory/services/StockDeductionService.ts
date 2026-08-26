// External Imports
import { PrismaClient } from '@prisma/client';

// Workspace Internal Imports
import { prisma } from '@shop/database';
import { RecipeNotFoundError, InsufficientStockError } from '../domain/errors';

// Main Logic Implementation
export class StockDeductionService {
  constructor(private readonly tx: PrismaClient | any = prisma) {}

  async executeDeduction(params: {
    shopId: string;
    menuItemId: string;
    orderQuantity: number;
    warehouseId: string;
    referenceId: string;
  }) {
    const { shopId, menuItemId, orderQuantity, warehouseId, referenceId } = params;

    const recipe = await this.tx.recipe.findFirst({
      where: { 
        menuItemId,
        ingredients: { some: { ingredient: { shopId } } }
      },
      include: {
        ingredients: { include: { ingredient: true } },
      },
    });

    if (!recipe) {
      throw new RecipeNotFoundError('Recipe not found for menu item in this shop');
    }

    for (const r of recipe.ingredients) {
      const totalRequiredQuantity = parseFloat(r.quantity.toString()) * orderQuantity;

      const updateResult = await this.tx.stock.updateMany({
        where: {
          ingredientId: r.ingredientId,
          warehouseId,
          shopId,
          quantity: { gte: totalRequiredQuantity },
        },
        data: {
          quantity: { decrement: totalRequiredQuantity },
        },
      });

      if (updateResult.count === 0) {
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
