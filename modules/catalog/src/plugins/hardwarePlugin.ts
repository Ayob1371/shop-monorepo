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
