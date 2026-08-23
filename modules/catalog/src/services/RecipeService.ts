import { prisma } from '@shop/database';
import { Prisma } from '@prisma/client';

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
      throw new Error('Recipe not found');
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
      throw new Error('Recipe not found for this variant');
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
        throw new Error('Recipe not found for this variant');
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
