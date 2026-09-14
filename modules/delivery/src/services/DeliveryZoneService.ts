// Imports
import { PrismaClient } from '@prisma/client';
import { DeliveryConfigDTO } from '../domain/types';
import { DeliveryConfigNotFoundError } from '../domain/errors';
import { DeliveryMapper } from '../infrastructure/mappers';

// Component / Service Logic
export class DeliveryZoneService {
  constructor(private readonly prisma: PrismaClient) {}

  async getActiveConfig(shopId: string): Promise<DeliveryConfigDTO> {
    // اسکوپ مستأجری: هر فروشگاه پیک‌بندی خودش را دارد
    const config = await this.prisma.deliveryConfig.findFirst({
      where: { shopId },
      orderBy: { updatedAt: 'desc' },
    });
    if (!config) throw new DeliveryConfigNotFoundError();
    return DeliveryMapper.toDeliveryConfigDTO(config);
  }

  async updateDeliveryRadius(shopId: string, radiusKm: number): Promise<DeliveryConfigDTO> {
    const existingConfig = await this.prisma.deliveryConfig.findFirst({ where: { shopId } });
    if (existingConfig) {
      const updated = await this.prisma.deliveryConfig.update({
        where: { id: existingConfig.id },
        data: { deliveryRadiusKm: radiusKm },
      });
      return DeliveryMapper.toDeliveryConfigDTO(updated);
    }
    const created = await this.prisma.deliveryConfig.create({
      data: { shopId, deliveryRadiusKm: radiusKm },
    });
    return DeliveryMapper.toDeliveryConfigDTO(created);
  }
}
