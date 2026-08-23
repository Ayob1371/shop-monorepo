// Interfaces & Types
export class DomainError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class DeliveryConfigNotFoundError extends DomainError {
  constructor() {
    super('Delivery configuration not found.', 'DELIVERY_CONFIG_NOT_FOUND');
  }
}

export class OutOfDeliveryRadiusError extends DomainError {
  constructor(distance: number, maxRadius: number) {
    super(`Location is out of delivery radius. Distance: ${distance.toFixed(2)}km, Max Radius: ${maxRadius}km.`, 'OUT_OF_DELIVERY_RADIUS');
  }
}
