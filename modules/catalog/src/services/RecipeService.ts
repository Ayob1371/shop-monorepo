import { prisma } from '@shop/database';
import { RecipeNotFoundError } from '../domain/errors';

export class RecipeService {
  async getRecipeDetails(recipeId: string) {
    const recipe = await prisma.recipe.findUnique({
      where: { id: recipeId },
      include: {
        ingredients: {
          include: {
            ingredient: true,
          },
        },
      },
    });

    if (!recipe) {
      throw new RecipeNotFoundError(recipeId);
    }

    return {
      id: recipe.id,
      preparationTime: recipe.preparationTime,
      ingredients: recipe.ingredients.map((ri) => ({
        inventoryItemId: ri.ingredientId,
        quantity: parseFloat(ri.quantity.toString()),
        unit: ri.unit ?? 'unit',
      })),
    };
  }

  async getRecipeForVariant(shopId: string | null, variantId: string) {
    const variant = await prisma.productVariant.findUnique({
      where: { id: variantId },
      include: {
        recipe: {
          include: {
            recipe: {
              include: {
                ingredients: true,
              },
            },
          },
        },
      },
    });

    if (!variant || !variant.recipe || !variant.recipe.recipe) {
      throw new RecipeNotFoundError(variantId);
    }

    // C1 fix: guard مستأجری — عدم تطابق به‌صورت 404 گزارش می‌شود تا
    // وجودِ رکورد متعلق به فروشگاه‌های دیگر لو نرود
    if (shopId && variant.shopId !== shopId) {
      throw new RecipeNotFoundError(variantId);
    }

    const recipe = variant.recipe.recipe;

    return {
      id: recipe.id,
      preparationTime: recipe.preparationTime,
      ingredients: recipe.ingredients.map((ri) => ({
        inventoryItemId: ri.ingredientId,
        quantity: parseFloat(ri.quantity.toString()),
        unit: ri.unit ?? 'unit',
      })),
    };
  }

  // Fix: قراردادن عملیات در یک Transaction برای جلوگیری از Loss Data
  async updateRecipe(
    shopId: string | null,
    variantId: string,
    ingredients: Array<{ inventoryItemId: string; quantity: number; unit: string }>,
    preparationTime: number,
    expectedVersion?: number
  ) {
    return await prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({
        where: { id: variantId },
        include: { recipe: true },
      });

      if (!variant || !variant.recipe) {
        throw new RecipeNotFoundError(variantId);
      }

      // Recipe writes must always have an authenticated tenant scope.
      if (!shopId || variant.shopId !== shopId) {
        throw new RecipeNotFoundError(variantId);
      }

      const recipeId = variant.recipe.recipeId;
      const recipe = await tx.recipe.findFirst({
        where: { id: recipeId, menuItem: { shopId } },
        select: { id: true },
      });
      if (!recipe) {
        throw new RecipeNotFoundError(variantId);
      }

      if (!Number.isInteger(preparationTime) || preparationTime < 0) {
        throw new Error('INVALID_RECIPE_PREPARATION_TIME');
      }
      if (ingredients.length === 0) {
        throw new Error('RECIPE_REQUIRES_AT_LEAST_ONE_INGREDIENT');
      }

      const ingredientIds = ingredients.map((item) => item.inventoryItemId);
      if (new Set(ingredientIds).size !== ingredientIds.length) {
        throw new Error('DUPLICATE_RECIPE_INGREDIENT');
      }
      if (ingredients.some((item) =>
        !Number.isFinite(item.quantity) || item.quantity <= 0 ||
        typeof item.unit !== 'string' || item.unit.trim().length === 0
      )) {
        throw new Error('INVALID_RECIPE_INGREDIENT_QUANTITY_OR_UNIT');
      }

      const ownedIngredients = await tx.ingredient.findMany({
        where: { id: { in: ingredientIds }, shopId },
        select: { id: true },
      });
      if (ownedIngredients.length !== ingredientIds.length) {
        throw new RecipeNotFoundError(variantId);
      }

      // expectedVersion remains reserved for the forthcoming immutable revision
      // contract; the mutable schema does not yet expose a version column.
      void expectedVersion;

      await tx.recipeIngredient.deleteMany({
        where: { recipeId },
      });

      return await tx.recipe.update({
        where: { id: recipeId },
        data: {
          preparationTime,
          ingredients: {
            create: ingredients.map((ing) => ({
              ingredientId: ing.inventoryItemId,
              quantity: ing.quantity,
              unit: ing.unit,
            })),
          },
        },
      });
    });
  }
}
