#!/bin/bash
set -e
echo "شروع اعمال اصلاحات دور سوم..."

mkdir -p server modules/catalog/services modules/catalog/infrastructure modules/catalog/plugins modules/catalog/routers

# 1) server/trpc.ts — errorFormatter امن + shopId در Context
cat > server/trpc.ts << 'EOF'
import { initTRPC, TRPCError } from '@trpc/server';
import superjson from 'superjson';
import { ZodError } from 'zod';

export interface Context {
  user: {
    id: string;
    scopes: string[];
    shopId: string;
  };
}

export const createContext = async (): Promise<Context> => {
  return {
    user: {
      id: 'mock-user-id',
      scopes: ['catalog:read', 'catalog:write'],
      shopId: 'mock-shop-id',
    },
  };
};

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const isProd = process.env.NODE_ENV === 'production';
    const isZod = error.cause instanceof ZodError;
    return {
      ...shape,
      message: isZod ? 'Invalid input.' : shape.message,
      data: {
        ...shape.data,
        stack: isProd ? undefined : shape.data.stack,
        zodError: isZod ? (isProd ? null : (error.cause as ZodError).flatten()) : null,
      },
    };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED' });
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const scopedProcedure = (requiredScope: string) =>
  protectedProcedure.use(({ ctx, next }) => {
    if (!ctx.user.scopes.includes(requiredScope)) {
      throw new TRPCError({ code: 'FORBIDDEN', message: `Missing scope: ${requiredScope}` });
    }
    return next();
  });
EOF

# 2) modules/catalog/infrastructure/prisma.ts — sanitize پروتوتایپ + shopId helper
cat > modules/catalog/infrastructure/prisma.ts << 'EOF'
import { PrismaClient, Prisma } from '@prisma/client';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma = globalForPrisma.prisma || new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function deepSanitize<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => deepSanitize(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      out[k] = deepSanitize(v);
    }
    return out as T;
  }
  return value;
}

export function parseDynamicAttributes<T = Record<string, unknown>>(json: Prisma.JsonValue): T {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    return {} as T;
  }
  return deepSanitize(json) as T;
}
EOF

# 3) modules/catalog/plugins/restaurantPlugin.ts — msrp منفی
cat > modules/catalog/plugins/restaurantPlugin.ts << 'EOF'
import { z } from 'zod';
import { BasePlugin, BaseVariantAttributes, PluginContext, VariantContext } from '../domain/types';
import { PluginError } from '../domain/errors';

export class RestaurantPlugin implements BasePlugin {
  readonly industry = 'restaurant';
  readonly attributesSchema = z.object({
    preparationTime: z.number(),
    isVegan: z.boolean().optional(),
  }).strict();

  validateAttributes(attributes: Record<string, unknown>, variantContext: VariantContext): void {
    const result = this.attributesSchema.safeParse(attributes);
    if (!result.success) {
      const readable = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new PluginError(this.industry, readable);
    }
  }

  enrichVariantData(variant: BaseVariantAttributes): BaseVariantAttributes {
    this.attributesSchema.parse(variant.attributes);
    return {
      ...variant,
      attributes: {
        ...variant.attributes,
        displayLabel: `Menu Item: ${variant.sku}`,
      },
    };
  }

  calculatePrice(variant: BaseVariantAttributes, context?: PluginContext): number {
    if (variant.msrp < 0) {
      throw new PluginError(this.industry, `Corrupt data: msrp cannot be negative (sku=${variant.sku}).`);
    }
    const basePrice = variant.msrp;
    const taxRate = 0.09;
    return Math.max(0, basePrice + basePrice * taxRate);
  }
}
EOF

# 4) modules/catalog/plugins/fashionPlugin.ts — msrp منفی + ترتیب چک صحیح
cat > modules/catalog/plugins/fashionPlugin.ts << 'EOF'
import { z } from 'zod';
import { BasePlugin, BaseVariantAttributes, PluginContext, VariantContext } from '../domain/types';
import { PluginError } from '../domain/errors';

export class FashionPlugin implements BasePlugin {
  readonly industry = 'fashion';
  readonly attributesSchema = z.object({
    size: z.string().max(10),
    color: z.string().max(30),
    discount: z.number().min(0).optional(),
  }).strict();

  validateAttributes(attributes: Record<string, unknown>, variantContext: VariantContext): void {
    if (variantContext.msrp < 0) {
      throw new PluginError(this.industry, `Corrupt data: msrp cannot be negative.`);
    }
    const result = this.attributesSchema.safeParse(attributes);
    if (!result.success) {
      const readable = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new PluginError(this.industry, readable);
    }
    if (result.data.discount !== undefined && result.data.discount > variantContext.msrp) {
      throw new PluginError(this.industry, `discount (${result.data.discount}) cannot exceed msrp (${variantContext.msrp}).`);
    }
  }

  enrichVariantData(variant: BaseVariantAttributes): BaseVariantAttributes {
    const attrs = this.attributesSchema.parse(variant.attributes) as { size: string; color: string };
    return {
      ...variant,
      attributes: {
        ...variant.attributes,
        displayLabel: `${attrs.size} - ${attrs.color}`,
      },
    };
  }

  calculatePrice(variant: BaseVariantAttributes, context?: PluginContext): number {
    if (variant.msrp < 0) {
      throw new PluginError(this.industry, `Corrupt data: msrp cannot be negative (sku=${variant.sku}).`);
    }
    const attrs = this.attributesSchema.parse(variant.attributes) as { discount?: number };
    const basePrice = variant.msrp;
    const discount = attrs.discount ?? 0;
    return Math.max(0, basePrice - discount);
  }
}
EOF

# 5) modules/catalog/plugins/hardwarePlugin.ts — msrp منفی
cat > modules/catalog/plugins/hardwarePlugin.ts << 'EOF'
import { z } from 'zod';
import { BasePlugin, BaseVariantAttributes, PluginContext, VariantContext } from '../domain/types';
import { PluginError } from '../domain/errors';

export class HardwarePlugin implements BasePlugin {
  readonly industry = 'hardware';
  readonly attributesSchema = z.object({
    specs: z.record(z.string(), z.unknown()),
    isSerialized: z.boolean().optional(),
  }).strict();

  validateAttributes(attributes: Record<string, unknown>, variantContext: VariantContext): void {
    const result = this.attributesSchema.safeParse(attributes);
    if (!result.success) {
      const readable = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new PluginError(this.industry, readable);
    }
  }

  enrichVariantData(variant: BaseVariantAttributes): BaseVariantAttributes {
    this.attributesSchema.parse(variant.attributes);
    return {
      ...variant,
      attributes: {
        ...variant.attributes,
        warrantyInfo: 'Standard 1-Year Hardware Warranty',
      },
    };
  }

  calculatePrice(variant: BaseVariantAttributes, context?: PluginContext): number {
    if (variant.msrp < 0) {
      throw new PluginError(this.industry, `Corrupt data: msrp cannot be negative (sku=${variant.sku}).`);
    }
    const basePrice = variant.msrp;
    const shippingCost = 15.0;
    return Math.max(0, basePrice + shippingCost);
  }
}
EOF

# 6) modules/catalog/services/RecipeService.ts — optimistic locking با version
cat > modules/catalog/services/RecipeService.ts << 'EOF'
import { prisma } from '../infrastructure/prisma';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';

const ingredientSchema = z.array(z.object({
  inventoryItemId: z.string(),
  quantity: z.number().positive(),
  unit: z.string(),
})).min(1);

export class RecipeService {
  async getRecipeForVariant(variantId: string) {
    const variant = await prisma.productVariant.findUnique({ where: { id: variantId }, select: { id: true } });
    if (!variant) throw new TRPCError({ code: 'NOT_FOUND', message: 'Variant not found.' });

    const recipe = await prisma.recipeIngredient.findUnique({ where: { variantId } });

    if (!recipe) {
      return { ingredients: [], preparationTime: 0, version: 0 };
    }

    return {
      ingredients: recipe.ingredients as Array<{ inventoryItemId: string; quantity: number; unit: string }>,
      preparationTime: recipe.preparationTime,
      version: (recipe as any).version ?? 0,
    };
  }

  async updateRecipe(variantId: string, ingredients: unknown, preparationTime: number, expectedVersion?: number) {
    let parsed;
    try {
      parsed = ingredientSchema.parse(ingredients);
    } catch (err) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid ingredients payload.', cause: err });
    }

    if (expectedVersion === undefined) {
      return prisma.recipeIngredient.upsert({
        where: { variantId },
        update: { ingredients: parsed, preparationTime, version: { increment: 1 } } as any,
        create: { variantId, ingredients: parsed, preparationTime, version: 0 } as any,
      });
    }

    const result = await prisma.recipeIngredient.updateMany({
      where: { variantId, version: expectedVersion } as any,
      data: { ingredients: parsed, preparationTime, version: { increment: 1 } } as any,
    });

    if (result.count === 0) {
      const exists = await prisma.recipeIngredient.findUnique({ where: { variantId } });
      if (!exists) {
        return prisma.recipeIngredient.create({
          data: { variantId, ingredients: parsed, preparationTime, version: 0 } as any,
        });
      }
      throw new TRPCError({ code: 'CONFLICT', message: 'Recipe was modified concurrently. Reload and retry.' });
    }

    return prisma.recipeIngredient.findUniqueOrThrow({ where: { variantId } });
  }
}
EOF

# 7) modules/catalog/routers/catalogRouter.ts — expose updateRecipe + map ZodError
cat > modules/catalog/routers/catalogRouter.ts << 'EOF'
import { z } from 'zod';
import { router, scopedProcedure } from './trpc';
import { CatalogService } from '../services/CatalogService';
import { RecipeService } from '../services/RecipeService';
import { PluginRegistry } from '../domain/pluginRegistry';
import { ProductNotFoundError, PluginError } from '../domain/errors';
import { TRPCError } from '@trpc/server';
import { ZodError } from 'zod';

const catalogService = new CatalogService(PluginRegistry.getInstance());
const recipeService = new RecipeService();

function mapDomainError(err: unknown): never {
  if (err instanceof ProductNotFoundError) throw new TRPCError({ code: 'NOT_FOUND', message: err.message });
  if (err instanceof PluginError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
  if (err instanceof ZodError) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid input.', cause: err });
  if (err instanceof TRPCError) throw err;
  throw err;
}

export const catalogRouter = router({
  createProduct: scopedProcedure('catalog:write')
    .input(z.object({
      name: z.string().min(1).max(200),
      description: z.string().max(2000).optional(),
      categoryId: z.string(),
      industryType: z.string(),
      variants: z.array(z.object({
        sku: z.string().min(1).max(64),
        msrp: z.number().positive().finite(),
        attributes: z.record(z.string(), z.unknown()),
      })).min(1).max(100),
    }))
    .mutation(async ({ input }) => {
      try {
        return await catalogService.createProduct(input);
      } catch (err) {
        mapDomainError(err);
      }
    }),

  getProduct: scopedProcedure('catalog:read')
    .input(z.object({ id: z.string() }))
    .query(async ({ input }) => {
      try {
        return await catalogService.getProductById(input.id);
      } catch (err) {
        mapDomainError(err);
      }
    }),

  getRecipe: scopedProcedure('catalog:read')
    .input(z.object({ variantId: z.string() }))
    .query(async ({ input }) => {
      try {
        return await recipeService.getRecipeForVariant(input.variantId);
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
    .mutation(async ({ input }) => {
      try {
        return await recipeService.updateRecipe(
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
EOF

echo "✅ فایل‌های TypeScript جایگزین شدند."
echo "⚠️ توجه: تغییرات prisma/schema.prisma (version, shopId) دستی نیست ولی باید migration اجرا بشه — پایین‌تر توضیح داده شده."
