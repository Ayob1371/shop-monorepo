// Imports
import { PrismaClient } from '@prisma/client';
import { ValidateDeliveryInput, ValidateDeliveryOutput } from '../domain/types';
import { OutOfDeliveryRadiusError } from '../domain/errors';
import { GeoService } from '../infrastructure/geo.service';
import { DeliveryZoneService } from './DeliveryZoneService';

// Component / Service Logic
export class DeliveryService {
  private readonly zoneService: DeliveryZoneService;

  constructor(private readonly prisma: PrismaClient) {
    this.zoneService = new DeliveryZoneService(prisma);
  }

  async validateCustomerLocation(input: ValidateDeliveryInput, shopId: string): Promise<ValidateDeliveryOutput> {
    const config = await this.zoneService.getActiveConfig(shopId);
    const source = { lat: config.shopLat.toNumber(), lng: config.shopLng.toNumber() };
    const destination = { lat: input.lat, lng: input.lng };

    const distance = GeoService.calculateHaversineDistance(source, destination);
    const maxRadius = config.deliveryRadiusKm.toNumber();
    const isWithinRadius = distance <= maxRadius;
    const mapLink = GeoService.generateCourierMapLink(input.lat, input.lng);

    if (!isWithinRadius) {
      throw new OutOfDeliveryRadiusError(distance, maxRadius);
    }

    return { isWithinRadius, distanceKm: distance, mapLink };
  }
}
