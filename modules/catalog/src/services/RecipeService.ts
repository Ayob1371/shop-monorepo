import { prisma } from '@shop/database';
import { RecipeNotFoundError } from '../domain/errors';

type RecipeIngredientInput = {
  inventoryItemId: string;
  quantity: number;
  unit: string;
};

function mapRevisionIngredients(ingredients: Array<{
  ingredientId: string;
  quantity: { toString(): string };
  unit: string;
}>) {
  return ingredients.map((item) => ({
    inventoryItemId: item.ingredientId,
    quantity: Number(item.quantity.toString()),
    unit: item.unit,
  }));
}

export class RecipeService {
  async getRecipeDetails(recipeId: string) {
    const recipe = await prisma.recipe.findUnique({
      where: { id: recipeId },
      include: {
        ingredients: true,
        currentRevision: { include: { ingredients: true } },
      },
    });

    if (!recipe) {
      throw new RecipeNotFoundError(recipeId);
    }

    return {
      id: recipe.id,
      version: recipe.currentRevision?.revisionNumber ?? 0,
      preparationTime: recipe.currentRevision?.preparationTime ?? recipe.preparationTime,
      ingredients: recipe.currentRevision
        ? mapRevisionIngredients(recipe.currentRevision.ingredients)
        : recipe.ingredients.map((item) => ({
            inventoryItemId: item.ingredientId,
            quantity: Number(item.quantity.toString()),
            unit: item.unit ?? 'unit',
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
                currentRevision: { include: { ingredients: true } },
              },
            },
          },
        },
      },
    });

    if (!variant || !variant.recipe || !variant.recipe.recipe) {
      throw new RecipeNotFoundError(variantId);
    }

    // عدم تطابق tenant به‌صورت 404 گزارش می‌شود تا وجود رکورد افشا نشود.
    if (shopId && variant.shopId !== shopId) {
      throw new RecipeNotFoundError(variantId);
    }

    const recipe = variant.recipe.recipe;
    return {
      id: recipe.id,
      version: recipe.currentRevision?.revisionNumber ?? 0,
      preparationTime: recipe.currentRevision?.preparationTime ?? recipe.preparationTime,
      ingredients: recipe.currentRevision
        ? mapRevisionIngredients(recipe.currentRevision.ingredients)
        : recipe.ingredients.map((item) => ({
            inventoryItemId: item.ingredientId,
            quantity: Number(item.quantity.toString()),
            unit: item.unit ?? 'unit',
          })),
    };
  }

  async updateRecipe(
    shopId: string | null,
    variantId: string,
    ingredients: RecipeIngredientInput[],
    preparationTime: number,
    expectedVersion?: number
  ) {
    return prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({
        where: { id: variantId },
        include: { recipe: true },
      });

      if (!variant || !variant.recipe || !shopId || variant.shopId !== shopId) {
        throw new RecipeNotFoundError(variantId);
      }

      const recipeId = variant.recipe.recipeId;
      const recipe = await tx.recipe.findFirst({
        where: { id: recipeId, menuItem: { shopId } },
        select: { id: true, currentRevisionId: true },
      });
      if (!recipe) {
        throw new RecipeNotFoundError(variantId);
      }

      if (!Number.isInteger(preparationTime) || preparationTime < 0) {
        throw new Error('INVALID_RECIPE_PREPARATION_TIME');
      }
      if (!Array.isArray(ingredients) || ingredients.length === 0) {
        throw new Error('RECIPE_REQUIRES_AT_LEAST_ONE_INGREDIENT');
      }

      const ingredientIds = ingredients.map((item) => item.inventoryItemId);
      if (ingredientIds.some((id) => typeof id !== 'string' || id.trim().length === 0) ||
          new Set(ingredientIds).size !== ingredientIds.length) {
        throw new Error('DUPLICATE_OR_INVALID_RECIPE_INGREDIENT');
      }
      if (ingredients.some((item) =>
        !Number.isFinite(item.quantity) || item.quantity <= 0 ||
        typeof item.unit !== 'string' || item.unit.trim().length === 0
      )) {
        throw new Error('INVALID_RECIPE_INGREDIENT_QUANTITY_OR_UNIT');
      }

      const ownedIngredients = await tx.ingredient.findMany({
        where: { id: { in: ingredientIds }, shopId },
        select: { id: true, name: true },
      });
      if (ownedIngredients.length !== ingredientIds.length) {
        throw new RecipeNotFoundError(variantId);
      }

      const currentRevision = recipe.currentRevisionId
        ? await tx.recipeRevision.findUnique({
            where: { id: recipe.currentRevisionId },
            select: { revisionNumber: true },
          })
        : null;
      const currentVersion = currentRevision?.revisionNumber ?? 0;

      if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
        throw new Error('RECIPE_VERSION_CONFLICT');
      }

      const latestRevision = await tx.recipeRevision.findFirst({
        where: { recipeId },
        orderBy: { revisionNumber: 'desc' },
        select: { revisionNumber: true },
      });
      const nextVersion = (latestRevision?.revisionNumber ?? 0) + 1;
      const ingredientNames = new Map(ownedIngredients.map((item) => [item.id, item.name]));

      const revision = await tx.recipeRevision.create({
        data: {
          recipeId,
          revisionNumber: nextVersion,
          preparationTime,
          ingredients: {
            create: ingredients.map((item) => ({
              ingredientId: item.inventoryItemId,
              ingredientNameSnapshot: ingredientNames.get(item.inventoryItemId)!,
              quantity: item.quantity,
              unit: item.unit.trim(),
            })),
          },
        },
        include: { ingredients: true },
      });

      // Compare-and-swap prevents two concurrent editors from silently replacing
      // the active revision. A failed CAS rolls back the newly-created revision.
      const activated = await tx.recipe.updateMany({
        where: { id: recipeId, currentRevisionId: recipe.currentRevisionId },
        data: {
          currentRevisionId: revision.id,
          preparationTime,
        },
      });
      if (activated.count !== 1) {
        throw new Error('RECIPE_VERSION_CONFLICT');
      }

      return tx.recipe.findUniqueOrThrow({
        where: { id: recipeId },
        include: { currentRevision: { include: { ingredients: true } } },
      });
    });
  }
}
