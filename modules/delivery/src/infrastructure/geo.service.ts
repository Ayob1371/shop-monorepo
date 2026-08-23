// Imports
import { CoordinatesInput } from '../domain/types';

// Constants
const EARTH_RADIUS_KM = 6371;
const GOOGLE_MAPS_BASE_URL = 'https://www.google.com/maps/search/?api=1&query=';

// Component / Service Logic
export class GeoService {
  static calculateHaversineDistance(source: CoordinatesInput, destination: CoordinatesInput): number {
    const toRad = (value: number): number => (value * Math.PI) / 180;
    const dLat = toRad(destination.lat - source.lat);
    const dLng = toRad(destination.lng - source.lng);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(source.lat)) * Math.cos(toRad(destination.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS_KM * c;
  }

  static generateCourierMapLink(lat: number, lng: number): string {
    return `${GOOGLE_MAPS_BASE_URL}${lat},${lng}`;
  }
}
