// Imports
import { PrismaClient } from '@prisma/client';
import { DeliveryConfigDTO } from '../domain/types';
import { DeliveryConfigNotFoundError } from '../domain/errors';
import { DeliveryMapper } from '../infrastructure/mappers';

// Component / Service Logic
export class DeliveryZoneService {
  constructor(private readonly prisma: PrismaClient) {}

  async getActiveConfig(): Promise<DeliveryConfigDTO> {
    const config = await this.prisma.deliveryConfig.findFirst({
      orderBy: { updatedAt: 'desc' },
    });
    if (!config) throw new DeliveryConfigNotFoundError();
    return DeliveryMapper.toDeliveryConfigDTO(config);
  }

  async updateDeliveryRadius(radiusKm: number): Promise<DeliveryConfigDTO> {
    const existingConfig = await this.prisma.deliveryConfig.findFirst();
    if (existingConfig) {
      const updated = await this.prisma.deliveryConfig.update({
        where: { id: existingConfig.id },
        data: { deliveryRadiusKm: radiusKm },
      });
      return DeliveryMapper.toDeliveryConfigDTO(updated);
    }
    const created = await this.prisma.deliveryConfig.create({
      data: { deliveryRadiusKm: radiusKm },
    });
    return DeliveryMapper.toDeliveryConfigDTO(created);
  }
}
