// External Imports
import { PrismaClient } from '@prisma/client';

// Workspace Internal Imports
import { prisma } from '@shop/database';
import { RecipeNotFoundError, InsufficientStockError, WarehouseNotFoundError } from '../domain/errors';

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

    const warehouse = await this.tx.warehouse.findFirst({
      where: { id: warehouseId, shopId },
      select: { id: true },
    });
    if (!warehouse) {
      throw new WarehouseNotFoundError(warehouseId);
    }

    const recipe = await this.tx.recipe.findFirst({
      where: {
        menuItemId,
        menuItem: { shopId },
        ingredients: { some: { ingredient: { shopId } } },
      },
      include: {
        ingredients: { include: { ingredient: true } },
      },
    });

    if (!recipe) {
      throw new RecipeNotFoundError(menuItemId);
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
        throw new InsufficientStockError(
          r.ingredient.name,
          totalRequiredQuantity,
          0
        );
      }

      await this.tx.stockMovementLog.create({
        data: {
          shopId,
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
