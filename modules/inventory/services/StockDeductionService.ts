// External Imports
import { Prisma, PrismaClient } from '@prisma/client';

// Workspace Internal Imports
import { prisma } from '@shop/database';
import { RecipeNotFoundError, InsufficientStockError } from '../domain/errors';

// Main Logic Implementation
export class StockDeductionService {
  constructor(private readonly tx: PrismaClient | Prisma.TransactionClient = prisma) {}

  async executeDeduction(params: {
    shopId: string;
    menuItemId: string;
    orderQuantity: number;
    warehouseId: string;
    referenceId: string;
  }) {
    const { shopId, menuItemId, orderQuantity, warehouseId, referenceId } = params;

    if (!Number.isSafeInteger(orderQuantity) || orderQuantity <= 0) {
      throw new Error('INVALID_ORDER_QUANTITY');
    }

    const [menuItem, warehouse] = await Promise.all([
      this.tx.menuItem.findFirst({
        where: { id: menuItemId, shopId },
        select: { id: true },
      }),
      this.tx.warehouse.findFirst({
        where: { id: warehouseId, shopId },
        select: { id: true },
      }),
    ]);

    if (!menuItem || !warehouse) {
      throw new RecipeNotFoundError(menuItemId);
    }

    const recipe = await this.tx.recipe.findFirst({
      where: { menuItemId },
      include: {
        currentRevision: {
          include: {
            ingredients: {
              include: { ingredient: true },
              orderBy: { ingredientId: 'asc' },
            },
          },
        },
      },
    });

    if (!recipe?.currentRevision || recipe.currentRevision.ingredients.length === 0) {
      // Legacy mutable recipes are not safe inputs for automatic deduction.
      throw new RecipeNotFoundError(menuItemId);
    }

    const revisionIngredients = recipe.currentRevision.ingredients;
    if (revisionIngredients.some((item) =>
      item.ingredient.shopId !== shopId ||
      item.normalizedBaseQuantity === null ||
      !item.baseUnitSymbolSnapshot ||
      !item.conversionRuleVersion
    )) {
      throw new Error('RECIPE_REVISION_UNIT_NORMALIZATION_REQUIRED');
    }

    for (const item of revisionIngredients) {
      const totalRequiredQuantity = new Prisma.Decimal(item.normalizedBaseQuantity!.toString())
        .mul(orderQuantity);

      const updateResult = await this.tx.stock.updateMany({
        where: {
          ingredientId: item.ingredientId,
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
          item.ingredientNameSnapshot,
          Number(totalRequiredQuantity.toString()),
          0
        );
      }

      await this.tx.stockMovementLog.create({
        data: {
          shopId,
          ingredientId: item.ingredientId,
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
