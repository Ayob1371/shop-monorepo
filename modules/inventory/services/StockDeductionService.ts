// External Imports
import { Prisma, PrismaClient } from '@prisma/client';

// Workspace Internal Imports
import { prisma } from '@shop/database';
import { RecipeNotFoundError, InsufficientStockError, InvalidOrderQuantityError } from '../domain/errors';

// Main Logic Implementation
export class StockDeductionService {
  constructor(private readonly tx: PrismaClient | Prisma.TransactionClient = prisma) {}

  async executeDeduction(params: {
    shopId: string;
    menuItemId: string;
    orderQuantity: number;
    warehouseId: string;
    referenceId: string;
    orderId: string;
    orderItemId: string;
  }) {
    const { shopId, menuItemId, orderQuantity, warehouseId, referenceId, orderId, orderItemId } = params;

    if (!Number.isSafeInteger(orderQuantity) || orderQuantity <= 0) {
      throw new InvalidOrderQuantityError(orderQuantity);
    }

    // The unique orderItemId constraint is the durable idempotency key.
    // This row must share the caller's transaction with all stock writes.
    const orderItem = await this.tx.orderItem.findFirst({
      where: { id: orderItemId, orderId, menuItemId, order: { is: { shopId } } },
      select: { id: true },
    });
    if (!orderItem) throw new Error('ORDER_ITEM_NOT_FOUND_OR_TENANT_MISMATCH');

    const existingDeduction = await this.tx.inventoryDeduction.findUnique({
      where: { orderItemId },
      select: { id: true, shopId: true, orderId: true },
    });
    if (existingDeduction) {
      if (existingDeduction.shopId !== shopId || existingDeduction.orderId !== orderId) {
        throw new Error('INVENTORY_DEDUCTION_TENANT_MISMATCH');
      }
      return { alreadyDeducted: true as const };
    }

    await this.tx.inventoryDeduction.create({
      data: { shopId, orderId, orderItemId },
    });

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
    return { alreadyDeducted: false as const };
  }
}
