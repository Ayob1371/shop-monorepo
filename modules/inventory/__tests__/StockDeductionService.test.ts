import { describe, expect, it, vi } from 'vitest';
import { StockDeductionService } from '../services/StockDeductionService';
import { RecipeNotFoundError, WarehouseNotFoundError } from '../domain/errors';

describe('StockDeductionService tenant isolation', () => {
  it('rejects a warehouse that does not belong to the requested shop', async () => {
    const tx = {
      warehouse: { findFirst: vi.fn().mockResolvedValue(null) },
      recipe: { findFirst: vi.fn() },
    };
    const service = new StockDeductionService(tx as any);

    await expect(service.executeDeduction({
      shopId: 'shop-a',
      menuItemId: 'menu-a',
      orderQuantity: 2,
      warehouseId: 'warehouse-shop-b',
      referenceId: 'order-a',
    })).rejects.toThrow(WarehouseNotFoundError);

    expect(tx.warehouse.findFirst).toHaveBeenCalledWith({
      where: { id: 'warehouse-shop-b', shopId: 'shop-a' },
      select: { id: true },
    });
    expect(tx.recipe.findFirst).not.toHaveBeenCalled();
  });

  it('requires the recipe menu item and ingredients to belong to the same shop', async () => {
    const tx = {
      warehouse: { findFirst: vi.fn().mockResolvedValue({ id: 'warehouse-a' }) },
      recipe: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const service = new StockDeductionService(tx as any);

    await expect(service.executeDeduction({
      shopId: 'shop-a',
      menuItemId: 'menu-shop-b',
      orderQuantity: 2,
      warehouseId: 'warehouse-a',
      referenceId: 'order-a',
    })).rejects.toThrow(RecipeNotFoundError);

    expect(tx.recipe.findFirst).toHaveBeenCalledWith({
      where: {
        menuItemId: 'menu-shop-b',
        menuItem: { shopId: 'shop-a' },
        ingredients: { some: { ingredient: { shopId: 'shop-a' } } },
      },
      include: {
        ingredients: { include: { ingredient: true } },
      },
    });
  });
});
