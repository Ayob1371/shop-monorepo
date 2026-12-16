import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StockDeductionService } from '../services/StockDeductionService';

const makeTx = () => ({
  orderItem: { findFirst: vi.fn().mockResolvedValue({ id: 'order-item-1', order: { branchId: null } }) },
  inventoryDeduction: {
    findUnique: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({ id: 'deduction-1' }),
  },
  menuItem: { findFirst: vi.fn().mockResolvedValue({ id: 'menu-1' }) },
  warehouse: { findFirst: vi.fn().mockResolvedValue({ id: 'warehouse-1' }) },
  recipe: {
    findFirst: vi.fn().mockResolvedValue({
      currentRevision: {
        id: 'revision-7',
        revisionNumber: 7,
        ingredients: [{
          id: 'revision-ingredient-1',
          ingredientId: 'ingredient-1',
          ingredientNameSnapshot: 'Flour snapshot',
          quantity: { toString: () => '0.25' },
          unit: 'KG',
          normalizedBaseQuantity: { toString: () => '250' },
          baseUnitSymbolSnapshot: 'G',
          conversionFactor: { toString: () => '1000' },
          conversionRuleVersion: 'units-v1',
          ingredient: { shopId: 'shop-1' },
        }],
      },
    }),
  },
  stock: {
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    findFirst: vi.fn().mockResolvedValue({ quantity: { toString: () => '125' } }),
  },
  stockMovementLog: { create: vi.fn().mockResolvedValue({ id: 'movement-1' }) },
});

describe('StockDeductionService immutable snapshots', () => {
  let tx: ReturnType<typeof makeTx>;
  const params = {
    shopId: 'shop-1',
    menuItemId: 'menu-1',
    orderQuantity: 2,
    warehouseId: 'warehouse-1',
    referenceId: 'order-item-1',
    orderId: 'order-1',
    orderItemId: 'order-item-1',
  };

  beforeEach(() => {
    tx = makeTx();
  });

  it('stores the exact recipe revision and scaled ingredient quantities before stock movement', async () => {
    const service = new StockDeductionService(tx as never);

    await expect(service.executeDeduction(params)).resolves.toEqual({ alreadyDeducted: false });

    expect(tx.inventoryDeduction.create).toHaveBeenCalledTimes(1);
    const createArgs = tx.inventoryDeduction.create.mock.calls[0][0];
    expect(createArgs.data).toMatchObject({
      shopId: 'shop-1',
      orderId: 'order-1',
      orderItemId: 'order-item-1',
      recipeRevisionId: 'revision-7',
      recipeRevisionNumber: 7,
    });
    expect(createArgs.data.lines.create[0]).toMatchObject({
      revisionIngredientId: 'revision-ingredient-1',
      ingredientId: 'ingredient-1',
      ingredientNameSnapshot: 'Flour snapshot',
      recipeUnit: 'KG',
      baseUnitSymbolSnapshot: 'G',
      conversionRuleVersion: 'units-v1',
    });
    const stockUpdate = tx.stock.updateMany.mock.calls[0][0];
    expect(stockUpdate.where.quantity.gte.toString()).toBe('500');
    expect(stockUpdate.data.quantity.decrement.toString()).toBe('500');
    expect(tx.stock.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.stockMovementLog.create).toHaveBeenCalledTimes(1);
  });

  it('does not create another snapshot or decrement stock for an already deducted order item', async () => {
    tx.inventoryDeduction.findUnique.mockResolvedValue({
      id: 'deduction-existing',
      shopId: 'shop-1',
      orderId: 'order-1',
    });

    const service = new StockDeductionService(tx as never);
    await expect(service.executeDeduction(params)).resolves.toEqual({ alreadyDeducted: true });

    expect(tx.inventoryDeduction.create).not.toHaveBeenCalled();
    expect(tx.stock.updateMany).not.toHaveBeenCalled();
    expect(tx.stockMovementLog.create).not.toHaveBeenCalled();
    expect(tx.recipe.findFirst).not.toHaveBeenCalled();
  });

  it('fails closed when the recipe revision has no normalized base quantity', async () => {
    const recipe = await tx.recipe.findFirst();
    (recipe.currentRevision.ingredients[0] as { normalizedBaseQuantity: null }).normalizedBaseQuantity = null;
    tx.recipe.findFirst.mockResolvedValue(recipe);

    const service = new StockDeductionService(tx as never);
    await expect(service.executeDeduction(params)).rejects.toThrow('RECIPE_REVISION_UNIT_NORMALIZATION_REQUIRED');

    expect(tx.inventoryDeduction.create).not.toHaveBeenCalled();
    expect(tx.stock.updateMany).not.toHaveBeenCalled();
  });

  it('uses an atomic sufficient-stock predicate and matching decrement amount', async () => {
    const service = new StockDeductionService(tx as never);
    await expect(service.executeDeduction(params)).resolves.toEqual({ alreadyDeducted: false });

    const update = tx.stock.updateMany.mock.calls[0][0];
    expect(update.where).toMatchObject({
      ingredientId: 'ingredient-1',
      warehouseId: 'warehouse-1',
      shopId: 'shop-1',
    });
    expect(update.where.quantity.gte.toString()).toBe('500');
    expect(update.data.quantity.decrement.toString()).toBe('500');
  });

  it('does not write a consumption movement when the conditional stock update affects no row', async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 0 });
    const service = new StockDeductionService(tx as never);

    await expect(service.executeDeduction(params)).rejects.toThrow();
    expect(tx.stock.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.stockMovementLog.create).not.toHaveBeenCalled();
  });

  it('reports the actual available quantity when stock is insufficient', async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 0 });
    tx.stock.findFirst.mockResolvedValue({ quantity: { toString: () => '125' } });
    const service = new StockDeductionService(tx as never);

    await expect(service.executeDeduction(params)).rejects.toMatchObject({
      name: 'InsufficientStockError',
      ingredientName: 'Flour snapshot',
      requestedQuantity: 500,
      availableQuantity: 125,
    });
    expect(tx.stock.findFirst).toHaveBeenCalledWith({
      where: { ingredientId: 'ingredient-1', warehouseId: 'warehouse-1', shopId: 'shop-1' },
      select: { quantity: true },
    });
    expect(tx.stockMovementLog.create).not.toHaveBeenCalled();
  });

  it('reports zero available quantity when no stock row exists', async () => {
    tx.stock.updateMany.mockResolvedValue({ count: 0 });
    tx.stock.findFirst.mockResolvedValue(null);
    const service = new StockDeductionService(tx as never);

    await expect(service.executeDeduction(params)).rejects.toMatchObject({
      name: 'InsufficientStockError',
      availableQuantity: 0,
    });
  });

  it('deducts only from the explicitly selected warehouse in the same shop', async () => {
    const service = new StockDeductionService(tx as never);

    await expect(service.executeDeduction({
      ...params,
      warehouseId: 'warehouse-kitchen-2',
    })).resolves.toEqual({ alreadyDeducted: false });

    expect(tx.warehouse.findFirst).toHaveBeenCalledWith({
      where: { id: 'warehouse-kitchen-2', shopId: 'shop-1' },
      select: { id: true },
    });
    expect(tx.stock.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        shopId: 'shop-1',
        warehouseId: 'warehouse-kitchen-2',
        ingredientId: 'ingredient-1',
      }),
    }));
  });

  it('restricts a branch-bound order to a warehouse assigned to that same branch', async () => {
    tx.orderItem.findFirst.mockResolvedValue({
      id: 'order-item-1',
      order: { branchId: 'branch-north' },
    });
    const service = new StockDeductionService(tx as never);

    await expect(service.executeDeduction(params)).resolves.toEqual({ alreadyDeducted: false });

    expect(tx.orderItem.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'order-item-1',
        orderId: 'order-1',
        menuItemId: 'menu-1',
        order: { is: { shopId: 'shop-1' } },
      },
      select: { id: true, order: { select: { branchId: true } } },
    });
    expect(tx.warehouse.findFirst).toHaveBeenCalledWith({
      where: { id: 'warehouse-1', shopId: 'shop-1', branchId: 'branch-north' },
      select: { id: true },
    });
  });

  it('does not deduct stock when the selected warehouse belongs to another branch', async () => {
    tx.orderItem.findFirst.mockResolvedValue({
      id: 'order-item-1',
      order: { branchId: 'branch-north' },
    });
    tx.warehouse.findFirst.mockResolvedValue(null);
    const service = new StockDeductionService(tx as never);

    await expect(service.executeDeduction(params)).rejects.toThrow();

    expect(tx.stock.updateMany).not.toHaveBeenCalled();
    expect(tx.stockMovementLog.create).not.toHaveBeenCalled();
    expect(tx.inventoryDeduction.create).not.toHaveBeenCalled();
  });

  it('rejects a warehouse that belongs to another shop without touching stock', async () => {
    tx.warehouse.findFirst.mockResolvedValue(null);
    const service = new StockDeductionService(tx as never);

    await expect(service.executeDeduction({
      ...params,
      warehouseId: 'foreign-shop-warehouse',
    })).rejects.toThrow();

    expect(tx.warehouse.findFirst).toHaveBeenCalledWith({
      where: { id: 'foreign-shop-warehouse', shopId: 'shop-1' },
      select: { id: true },
    });
    expect(tx.inventoryDeduction.create).not.toHaveBeenCalled();
    expect(tx.stock.updateMany).not.toHaveBeenCalled();
    expect(tx.stockMovementLog.create).not.toHaveBeenCalled();
  });

});
