import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecipeService } from '../src/services/RecipeService';
import { IngredientNotFoundError, RecipeNotFoundError } from '../src/domain/errors';

const mocks = vi.hoisted(() => ({
  productVariantFindFirst: vi.fn(),
  ingredientFindMany: vi.fn(),
  recipeIngredientDeleteMany: vi.fn(),
  recipeUpdate: vi.fn(),
  recipeFindUnique: vi.fn(),
  recipeFindFirst: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@shop/database', () => ({
  prisma: {
    productVariant: { findFirst: mocks.productVariantFindFirst },
    ingredient: { findMany: mocks.ingredientFindMany },
    recipe: { findFirst: mocks.recipeFindFirst },
    $transaction: mocks.transaction,
  },
}));

describe('RecipeService tenant isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (callback: (tx: any) => unknown) => callback({
      productVariant: { findFirst: mocks.productVariantFindFirst },
      ingredient: { findMany: mocks.ingredientFindMany },
      recipeIngredient: { deleteMany: mocks.recipeIngredientDeleteMany },
      recipe: {
        findUnique: mocks.recipeFindUnique,
        update: mocks.recipeUpdate,
      },
    }));
  });

  it('scopes direct recipe detail lookup to the active shop', async () => {
    mocks.recipeFindFirst.mockResolvedValueOnce(null);
    const service = new RecipeService();

    await expect(service.getRecipeDetails('recipe-shop-b', 'shop-a')).rejects.toThrow(RecipeNotFoundError);
    expect(mocks.recipeFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'recipe-shop-b', menuItem: { shopId: 'shop-a' } },
    }));
  });

  it('resolves a recipe variant only inside the active shop', async () => {
    mocks.productVariantFindFirst.mockResolvedValueOnce(null);
    const service = new RecipeService();

    await expect(service.getRecipeForVariant('shop-a', 'variant-shop-b')).rejects.toThrow(RecipeNotFoundError);
    expect(mocks.productVariantFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'variant-shop-b', shopId: 'shop-a' },
    }));
  });

  it('does not return recipe ingredient data linked to another shop', async () => {
    mocks.productVariantFindFirst.mockResolvedValueOnce({
      id: 'variant-a',
      shopId: 'shop-a',
      recipe: {
        recipe: {
          id: 'recipe-a',
          preparationTime: 5,
          ingredients: [{
            ingredientId: 'ingredient-shop-b',
            quantity: 1,
            unit: 'kg',
            ingredient: { shopId: 'shop-b' },
          }],
        },
      },
    });
    const service = new RecipeService();

    await expect(service.getRecipeForVariant('shop-a', 'variant-a')).rejects.toThrow(RecipeNotFoundError);
    expect(mocks.productVariantFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'variant-a', shopId: 'shop-a' },
    }));
  });

  it('rejects ingredients owned by another shop before replacing recipe rows', async () => {
    mocks.productVariantFindFirst.mockResolvedValueOnce({
      id: 'variant-a',
      shopId: 'shop-a',
      recipe: { recipeId: 'recipe-a' },
    });
    mocks.ingredientFindMany.mockResolvedValueOnce([]);

    const service = new RecipeService();
    await expect(service.updateRecipe('shop-a', 'variant-a', [
      { inventoryItemId: 'ingredient-shop-b', quantity: 1, unit: 'kg' },
    ], 5)).rejects.toThrow(IngredientNotFoundError);

    expect(mocks.ingredientFindMany).toHaveBeenCalledWith({
      where: { id: { in: ['ingredient-shop-b'] }, shopId: 'shop-a' },
      select: { id: true },
    });
    expect(mocks.recipeIngredientDeleteMany).not.toHaveBeenCalled();
    expect(mocks.recipeUpdate).not.toHaveBeenCalled();
  });
});
