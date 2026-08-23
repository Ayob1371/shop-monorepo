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
