export class DomainError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class SupplierNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Supplier with id ${id} not found.`, 'SUPPLIER_NOT_FOUND');
  }
}

export class IngredientNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Ingredient with id ${id} not found.`, 'INGREDIENT_NOT_FOUND');
  }
}

export class WarehouseNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Warehouse with id ${id} not found.`, 'WAREHOUSE_NOT_FOUND');
  }
}

export class DuplicateInvoiceError extends DomainError {
  constructor(invoiceNumber: string) {
    super(`Invoice with number ${invoiceNumber} already exists.`, 'DUPLICATE_INVOICE');
  }
}

export class InvalidPurchaseStatusError extends DomainError {
  constructor(currentStatus: string) {
    super(`Cannot post invoice. Current status is ${currentStatus}.`, 'INVALID_STATUS');
  }
}
