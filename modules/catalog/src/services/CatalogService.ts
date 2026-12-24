import { prisma } from '@shop/database';
import { parseDynamicAttributes } from '../infrastructure/attributes';
import { PluginRegistry } from '../domain/pluginRegistry';
import { ProductNotFoundError } from '../domain/errors';
import { BaseVariantAttributes } from '../domain/types';
import { Prisma } from '@prisma/client';
import { TRPCError } from '@trpc/server';

// Fix: حذف کامل any
function assertJsonSafe(value: unknown, maxBytes = 10_000, maxDepth = 20) {
  function checkDepth(v: unknown, depth: number) {
    if (depth > maxDepth) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'attributes nesting too deep.' });
    }
    if (v && typeof v === 'object') {
      for (const key of Object.keys(v as Record<string, unknown>)) {
        checkDepth((v as Record<string, unknown>)[key], depth + 1);
      }
    }
  }
  checkDepth(value, 0);

  let size: number;
  try {
    size = Buffer.byteLength(JSON.stringify(value));
  } catch {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'attributes could not be serialized.' });
  }
  if (size > maxBytes) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Attributes payload too large.' });
  }
}

export class CatalogService {
  constructor(private readonly registry: PluginRegistry) {}

  // Fix: shopId می‌تواند null باشد چون در اسکیمای User این فیلد وجود ندارد
  async createProduct(
    shopId: string | null,
    data: {
      name: string;
      categoryId: string;
      industryType: string;
      variants: Array<{ sku: string; msrp: number; attributes: Record<string, unknown> }>;
    }
  ) {
    if (!shopId) {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'An active shop is required to create a product.' });
    }
    const plugin = this.registry.getPlugin(data.industryType);
    data.variants.forEach((v) => {
      assertJsonSafe(v.attributes);
      plugin.validateAttributes(v.attributes, { msrp: v.msrp, sku: v.sku });
    });

    const category = await prisma.category.findUnique({ where: { id: data.categoryId } });
    if (!category) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid categoryId.' });
    }

    try {
      return await prisma.product.create({
        data: {
          shopId,
          name: data.name,
          categoryId: data.categoryId,
          industryType: data.industryType,
          variants: {
            create: data.variants.map((v) => ({
              shopId,
              sku: v.sku ?? null,
              msrp: v.msrp ?? null,
              attributes: v.attributes ? JSON.stringify(v.attributes) : null,
              name: v.sku || 'Default Variant', 
              price: v.msrp ?? 0,
            })),
          },
        },
        include: { variants: true },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === 'P2002') throw new TRPCError({ code: 'CONFLICT', message: 'SKU already exists in this shop.' });
        if (err.code === 'P2003') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid categoryId.' });
      }
      throw err;
    }
  }

  async getProductById(shopId: string | null, id: string) {
    if (!shopId) {
      throw new ProductNotFoundError(id);
    }
    const product = await prisma.product.findFirst({
      where: { id, shopId },
      include: { variants: true, category: true },
    });

    if (!product) throw new ProductNotFoundError(id);

    const plugin = this.registry.getPlugin(product.industryType ?? 'DEFAULT');

    const enrichedVariants = product.variants.map((v) => {
      const baseVariant: BaseVariantAttributes = {
        sku: v.sku ?? '',
        msrp: v.msrp ? parseFloat(v.msrp.toString()) : 0,
        attributes: parseDynamicAttributes(v.attributes),
      };
      return {
        ...v,
        enrichedAttributes: plugin.enrichVariantData(baseVariant).attributes,
        calculatedPrice: plugin.calculatePrice(baseVariant),
      };
    });

    return { ...product, variants: enrichedVariants };
  }
}
