export class CatalogDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogDomainError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ProductNotFoundError extends CatalogDomainError {
  constructor(productId: string) {
    super(`Product with ID '${productId}' was not found.`);
    this.name = 'ProductNotFoundError';
  }
}

export class RecipeNotFoundError extends CatalogDomainError {
  constructor(identifier: string) {
    super(`Recipe for '${identifier}' was not found.`);
    this.name = 'RecipeNotFoundError';
  }
}

export class PluginError extends CatalogDomainError {
  constructor(pluginName: string, message: string) {
    super(`Plugin '${pluginName}' encountered an error: ${message}`);
    this.name = 'PluginError';
  }
}

export class IngredientNotFoundError extends CatalogDomainError {
  constructor(ingredientId: string) {
    super(`Ingredient '${ingredientId}' was not found in the selected shop.`);
    this.name = 'IngredientNotFoundError';
  }
}
