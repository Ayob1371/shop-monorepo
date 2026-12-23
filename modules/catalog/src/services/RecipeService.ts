import { prisma } from '@shop/database';
import { RecipeNotFoundError, IngredientNotFoundError } from '../domain/errors';

export class RecipeService {
  async getRecipeDetails(recipeId: string, shopId: string | null) {
    if (!shopId) {
      throw new RecipeNotFoundError(recipeId);
    }

    const recipe = await prisma.recipe.findFirst({
      where: { id: recipeId, menuItem: { shopId } },
      include: {
        ingredients: {
          include: {
            ingredient: true,
          },
        },
      },
    });

    if (!recipe || recipe.ingredients.some((item) => item.ingredient.shopId !== shopId)) {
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
    if (!shopId) {
      throw new RecipeNotFoundError(variantId);
    }

    const variant = await prisma.productVariant.findFirst({
      where: { id: variantId, shopId },
      include: {
        recipe: {
          include: {
            recipe: {
              include: {
                ingredients: { include: { ingredient: true } },
              },
            },
          },
        },
      },
    });

    if (!variant || !variant.recipe || !variant.recipe.recipe) {
      throw new RecipeNotFoundError(variantId);
    }

    const recipe = variant.recipe.recipe;
    if (recipe.ingredients.some((item) => item.ingredient.shopId !== shopId)) {
      throw new RecipeNotFoundError(variantId);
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

  // Fix: قراردادن عملیات در یک Transaction برای جلوگیری از Loss Data
  async updateRecipe(
    shopId: string | null,
    variantId: string,
    ingredients: Array<{ inventoryItemId: string; quantity: number; unit: string }>,
    preparationTime: number,
    expectedVersion?: number
  ) {
    if (!shopId) {
      throw new RecipeNotFoundError(variantId);
    }

    return await prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findFirst({
        where: { id: variantId, shopId },
        include: { recipe: true },
      });

      if (!variant || !variant.recipe) {
        throw new RecipeNotFoundError(variantId);
      }

      const ingredientIds = ingredients.map((ingredient) => ingredient.inventoryItemId);
      const ownedIngredients = await tx.ingredient.findMany({
        where: { id: { in: ingredientIds }, shopId },
        select: { id: true },
      });
      const ownedIngredientIds = new Set(ownedIngredients.map((ingredient) => ingredient.id));
      const foreignIngredient = ingredientIds.find((ingredientId) => !ownedIngredientIds.has(ingredientId));
      if (foreignIngredient) {
        throw new IngredientNotFoundError(foreignIngredient);
      }

      const recipeId = variant.recipe.recipeId;

      // Fix: پیاده‌سازی Optimistic Locking با expectedVersion
      if (expectedVersion !== undefined) {
        const currentRecipe = await tx.recipe.findUnique({ where: { id: recipeId } });
        // نکته: در اسکیمای فعلی شما فیلد version وجود ندارد، پس این بخش تا زمان اضافه شدن فیلد به اسکیما کامنت می‌ماند
        // if (currentRecipe?.version !== expectedVersion) {
        //   throw new Error('CONFLICT: Recipe has been modified by another user');
        // }
      }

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
