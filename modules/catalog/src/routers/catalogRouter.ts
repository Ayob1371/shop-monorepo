import { z } from 'zod';
import { router, scopedProcedure } from './trpc';
import { CatalogService } from '../services/CatalogService';
import { RecipeService } from '../services/RecipeService';
import { PluginRegistry } from '../domain/pluginRegistry';
import { ProductNotFoundError, PluginError, RecipeNotFoundError, IngredientNotFoundError } from '../domain/errors';
import { TRPCError } from '@trpc/server';
import { ZodError } from 'zod';

const catalogService = new CatalogService(PluginRegistry.getInstance());
const recipeService = new RecipeService();

function mapDomainError(err: unknown): never {
  if (err instanceof ProductNotFoundError) throw new TRPCError({ code: 'NOT_FOUND', message: err.message });
  if (err instanceof RecipeNotFoundError) throw new TRPCError({ code: 'NOT_FOUND', message: err.message });
  if (err instanceof IngredientNotFoundError) throw new TRPCError({ code: 'NOT_FOUND', message: err.message });
  if (err instanceof PluginError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
  if (err instanceof ZodError) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid input.', cause: err });
  if (err instanceof TRPCError) throw err;
  throw err;
}

export const catalogRouter = router({
  createProduct: scopedProcedure('catalog:write')
    .input(z.object({
      name: z.string().min(1).max(200),
      categoryId: z.string(),
      industryType: z.string(),
      variants: z.array(z.object({
        sku: z.string().min(1).max(64),
        msrp: z.number().positive().finite(),
        attributes: z.record(z.string(), z.unknown()),
      })).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await catalogService.createProduct(ctx.user.shopId, input);
      } catch (err) {
        mapDomainError(err);
      }
    }),

  getProduct: scopedProcedure('catalog:read')
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      try {
        return await catalogService.getProductById(ctx.user.shopId, input.id);
      } catch (err) {
        mapDomainError(err);
      }
    }),

  getRecipe: scopedProcedure('catalog:read')
    .input(z.object({ variantId: z.string() }))
    .query(async ({ ctx, input }) => {
      try {
        return await recipeService.getRecipeForVariant(ctx.user.shopId, input.variantId);
      } catch (err) {
        mapDomainError(err);
      }
    }),

  updateRecipe: scopedProcedure('catalog:write')
    .input(z.object({
      variantId: z.string(),
      ingredients: z.array(z.object({
        inventoryItemId: z.string(),
        quantity: z.number().positive(),
        unit: z.string(),
      })).min(1),
      preparationTime: z.number().int().nonnegative(),
      expectedVersion: z.number().int().nonnegative().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await recipeService.updateRecipe(
          ctx.user.shopId,
          input.variantId,
          input.ingredients,
          input.preparationTime,
          input.expectedVersion
        );
      } catch (err) {
        mapDomainError(err);
      }
    }),
});

export type CatalogRouter = typeof catalogRouter;
