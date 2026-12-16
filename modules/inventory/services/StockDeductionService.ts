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

    const orderItem = await this.tx.orderItem.findFirst({
      where: { id: orderItemId, orderId, menuItemId, order: { is: { shopId } } },
      select: { id: true, order: { select: { branchId: true } } },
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

    const [menuItem, warehouse] = await Promise.all([
      this.tx.menuItem.findFirst({
        where: { id: menuItemId, shopId },
        select: { id: true },
      }),
      this.tx.warehouse.findFirst({
        where: {
          id: warehouseId,
          shopId,
          ...(orderItem.order.branchId ? { branchId: orderItem.order.branchId } : {}),
        },
        select: { id: true },
      }),
    ]);
    if (!menuItem || !warehouse) throw new RecipeNotFoundError(menuItemId);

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
      throw new RecipeNotFoundError(menuItemId);
    }

    const revision = recipe.currentRevision;
    const revisionIngredients = revision.ingredients;
    if (revisionIngredients.some((item) =>
      item.ingredient.shopId !== shopId ||
      item.normalizedBaseQuantity === null ||
      !item.baseUnitSymbolSnapshot ||
      item.conversionFactor === null ||
      !item.conversionRuleVersion
    )) {
      throw new Error('RECIPE_REVISION_UNIT_NORMALIZATION_REQUIRED');
    }

    const snapshotLines = revisionIngredients.map((item) => {
      const normalizedBaseQuantity = new Prisma.Decimal(item.normalizedBaseQuantity!.toString());
      const requiredBaseQuantity = normalizedBaseQuantity.mul(orderQuantity);
      return {
        revisionIngredientId: item.id,
        ingredientId: item.ingredientId,
        ingredientNameSnapshot: item.ingredientNameSnapshot,
        recipeQuantity: item.quantity,
        recipeUnit: item.unit,
        normalizedBaseQuantity,
        requiredBaseQuantity,
        baseUnitSymbolSnapshot: item.baseUnitSymbolSnapshot!,
        conversionFactor: item.conversionFactor!,
        conversionRuleVersion: item.conversionRuleVersion!,
      };
    });

    // Persist the immutable recipe/ingredient evidence before stock writes.
    // The caller's transaction guarantees the snapshot and stock movements commit together.
    await this.tx.inventoryDeduction.create({
      data: {
        shopId,
        orderId,
        orderItemId,
        recipeRevisionId: revision.id,
        recipeRevisionNumber: revision.revisionNumber,
        lines: { create: snapshotLines },
      },
    });

    for (const line of snapshotLines) {
      const updateResult = await this.tx.stock.updateMany({
        where: {
          ingredientId: line.ingredientId,
          warehouseId,
          shopId,
          quantity: { gte: line.requiredBaseQuantity },
        },
        data: {
          quantity: { decrement: line.requiredBaseQuantity },
        },
      });

      if (updateResult.count === 0) {
        // The conditional decrement is authoritative. Read the current quantity
        // only after it fails so the domain error reports useful diagnostic data.
        const currentStock = await this.tx.stock.findFirst({
          where: { ingredientId: line.ingredientId, warehouseId, shopId },
          select: { quantity: true },
        });
        throw new InsufficientStockError(
          line.ingredientNameSnapshot,
          Number(line.requiredBaseQuantity.toString()),
          Number(currentStock?.quantity.toString() ?? '0')
        );
      }

      await this.tx.stockMovementLog.create({
        data: {
          shopId,
          ingredientId: line.ingredientId,
          warehouseId,
          quantity: line.requiredBaseQuantity,
          type: 'CONSUMPTION',
          referenceId,
          sourceWarehouseId: null,
        },
      });
    }
    return { alreadyDeducted: false as const };
  }
}
