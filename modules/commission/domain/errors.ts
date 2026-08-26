// Interfaces & Types
export class DomainError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class ShopNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Shop with id ${id} not found.`, 'SHOP_NOT_FOUND');
  }
}
