/**
 * Delivery-address layer: device location (one-tap permission) + reverse
 * geocoding to a human-readable address. Pure transport/domain — no React.
 *
 * Future contract (admin panel / backend): DeliveryAddress is what the
 * orders module will receive. Shape is frozen now, source can change.
 */

export interface DeliveryAddress {
  /** Device GPS coordinates — present only when the user granted access. */
  lat?: number;
  lng?: number;
  /** Human-readable address (reverse-geocoded or typed manually). */
  label: string;
  note?: string;
  /** Which path produced this address — for the UI badge and logs. */
  source: 'gps' | 'manual';
}

export interface GeoStatus {
  status: 'idle' | 'locating' | 'ready' | 'denied' | 'failed';
  address: DeliveryAddress | null;
}

export function isGeolocationAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator;
}

/** One-shot precise fix — the browser asks the user once, we cache nothing. */
export function requestDeviceLocation(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!isGeolocationAvailable()) {
      reject(new Error('unsupported'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (error) => {
        reject(error.code === error.PERMISSION_DENIED ? new Error('denied') : new Error('failed'));
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  });
}

/** Coordinates → readable address via OpenStreetMap Nominatim (keyless). */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=fa`;

  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('geocode-failed');

  const data: unknown = await response.json();
  if (typeof data !== 'object' || data === null) throw new Error('geocode-failed');

  const displayName = (data as { display_name?: unknown }).display_name;
  if (typeof displayName !== 'string' || displayName === '') throw new Error('geocode-failed');

  return displayName;
}
