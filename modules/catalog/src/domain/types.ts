import { z } from 'zod';

export type KnownIndustryType = 'restaurant' | 'fashion' | 'hardware';
export type IndustryType = KnownIndustryType | (string & {});

export interface BaseProductAttributes {
  name: string;
  description?: string;
}

export interface BaseVariantAttributes {
  sku: string;
  barcode?: string;
  msrp: number;
  attributes: Record<string, unknown>;
}

export interface PluginContext {
  productId?: string;
  variantId?: string;
}

// Fix OCP: Added variantContext for cross-field validation (e.g., discount <= msrp)
export interface VariantContext {
  msrp: number;
  sku: string;
}

export interface BasePlugin {
  readonly industry: IndustryType;
  readonly attributesSchema: z.ZodType;
  
  validateAttributes(attributes: Record<string, unknown>, variantContext: VariantContext): void;
  enrichVariantData(variant: BaseVariantAttributes): BaseVariantAttributes;
  calculatePrice(variant: BaseVariantAttributes, context?: PluginContext): number;
}
