// Imports
import { Prisma } from '@prisma/client';

// Interfaces & Types
export interface CoordinatesInput {
  lat: number;
  lng: number;
}

export interface DeliveryConfigDTO {
  id: string;
  deliveryRadiusKm: Prisma.Decimal;
  shopLat: Prisma.Decimal;
  shopLng: Prisma.Decimal;
}

export interface ValidateDeliveryInput {
  lat: number;
  lng: number;
  address: string;
}

export interface ValidateDeliveryOutput {
  isWithinRadius: boolean;
  distanceKm: number;
  mapLink: string;
}
