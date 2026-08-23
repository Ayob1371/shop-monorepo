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
