// Imports
import { DeliveryConfig } from '@prisma/client';
import { DeliveryConfigDTO } from '../domain/types';

// Component / Service Logic
export class DeliveryMapper {
  static toDeliveryConfigDTO(config: DeliveryConfig): DeliveryConfigDTO {
    return {
      id: config.id,
      deliveryRadiusKm: config.deliveryRadiusKm,
      shopLat: config.shopLat,
      shopLng: config.shopLng,
    };
  }
}
