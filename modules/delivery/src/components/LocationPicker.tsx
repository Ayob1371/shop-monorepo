'use client';

// Imports
import { useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

// Interfaces & Types
interface LocationData {
  lat: number;
  lng: number;
  province: string;
  city: string;
  street: string;
  fullAddress: string;
}

interface LocationPickerProps {
  onLocationSelect: (data: LocationData) => void;
}

// Constants
const NOMINATIM_BASE_URL = 'https://nominatim.openstreetmail.org/reverse?format=json&';
const DEFAULT_CENTER: L.LatLngExpression = [35.6892, 51.3890]; // Tehran

const mapIcon = L.icon({
  iconUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

// Helper Functions
async function fetchReverseGeocode(lat: number, lng: number): Promise<LocationData> {
  const response = await fetch(`${NOMINATIM_BASE_URL}lat=${lat}&lon=${lng}`);
  if (!response.ok) throw new Error('Failed to fetch address from OpenStreetMap.');
  
  const data = await response.json();
  const address = data.address || {};

  return {
    lat,
    lng,
    province: address.state || 'نامشخص',
    city: address.city || address.town || address.village || 'نامشخص',
    street: address.road || address.pedestrian || 'نامشخص',
    fullAddress: data.display_name || 'آدرس یافت نشد',
  };
}

// Component / Service Logic
function MapEventHandler({ onLocationSelect }: { onLocationSelect: (pos: L.LatLng) => void }) {
  useMapEvents({
    click(e) {
      onLocationSelect(e.latlng);
    },
  });
  return null;
}

export function LocationPicker({ onLocationSelect }: LocationPickerProps) {
  const [position, setPosition] = useState<L.LatLng | null>(null);
  const [addressData, setAddressData] = useState<LocationData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleLocationUpdate = async (lat: number, lng: number) => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchReverseGeocode(lat, lng);
      setAddressData(data);
      onLocationSelect(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unknown error occurred.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleUseGPS = () => {
    setIsLoading(true);
    setError(null);
    
    if (!navigator.geolocation) {
      setError('مرورگر شما از قابلیت موقعیت‌یابی پشتیبانی نمی‌کند.');
      setIsLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setPosition(L.latLng(latitude, longitude));
        handleLocationUpdate(latitude, longitude);
      },
      (err) => {
        setError('دسترسی به موقعیت مکانی رد شد یا خطایی رخ داد.');
        setIsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  return (
    <div className="flex flex-col gap-4 p-4 rounded-lg border border-gray-200 shadow-sm">
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold text-gray-800">انتخاب آدرس تحویل</h2>
        <button
          onClick={handleUseGPS}
          disabled={isLoading}
          className="flex items-center justify-center gap-2 w-full h-12 px-4 rounded-md bg-blue-600 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? 'در حال دریافت موقعیت...' : 'استفاده از مکان فعلی (GPS)'}
        </button>
      </div>

      {error && (
        <p className="p-2 rounded-md bg-red-50 text-sm text-red-600 text-center">{error}</p>
      )}

      <div className="h-64 w-full rounded-lg overflow-hidden border border-gray-300 z-0">
        <MapContainer center={DEFAULT_CENTER} zoom={13} className="h-full w-full">
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          />
          {position && <Marker position={position} icon={mapIcon} />}
          <MapEventHandler onLocationSelect={(pos) => {
            setPosition(pos);
            handleLocationUpdate(pos.lat, pos.lng);
          }} />
        </MapContainer>
      </div>

      {addressData && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-gray-500">استان</label>
            <input
              type="text"
              value={addressData.province}
              readOnly
              className="h-10 px-3 rounded-md border border-gray-300 bg-gray-50 text-sm text-gray-700"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-gray-500">شهر</label>
            <input
              type="text"
              value={addressData.city}
              readOnly
              className="h-10 px-3 rounded-md border border-gray-300 bg-gray-50 text-sm text-gray-700"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-gray-500">خیابان</label>
            <input
              type="text"
              value={addressData.street}
              readOnly
              className="h-10 px-3 rounded-md border border-gray-300 bg-gray-50 text-sm text-gray-700"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-gray-500">آدرس کامل</label>
            <textarea
              value={addressData.fullAddress}
              readOnly
              className="h-10 px-3 py-2 rounded-md border border-gray-300 bg-gray-50 text-sm text-gray-700"
            />
          </div>
        </div>
      )}
    </div>
  );
}

// Exports
export type { LocationData, LocationPickerProps };
