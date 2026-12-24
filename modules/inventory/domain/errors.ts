export class InsufficientStockError extends Error {
  constructor(
    public readonly ingredientName: string,
    public readonly requestedQuantity: number,
    public readonly availableQuantity: number
  ) {
    super(`Insufficient stock for ${ingredientName}. Requested: ${requestedQuantity}, Available: ${availableQuantity}`);
    this.name = 'InsufficientStockError';
  }
}

export class RecipeNotFoundError extends Error {
  constructor(public readonly menuItemId: string) {
    super(`Recipe mapping not found for menu item: ${menuItemId}`);
    this.name = 'RecipeNotFoundError';
  }
}

export class InvalidOrderQuantityError extends Error {
  constructor(public readonly providedQuantity: number) {
    super(`Order quantity must be a positive integer. Provided: ${providedQuantity}`);
    this.name = 'InvalidOrderQuantityError';
  }
}

export class WarehouseNotFoundError extends Error {
  constructor(public readonly warehouseId: string) {
    super(`Warehouse not found in the selected shop: ${warehouseId}`);
    this.name = 'WarehouseNotFoundError';
  }
}
