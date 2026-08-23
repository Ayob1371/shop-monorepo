'use client';

// Imports
import dynamic from 'next/dynamic';
import { LocationPickerProps } from './LocationPicker';

// Component / Service Logic
const DynamicLocationPicker = dynamic(
  () => import('./LocationPicker').then((mod) => mod.LocationPicker),
  {
    ssr: false,
    loading: () => <p className="text-center text-gray-500 p-4">در حال بارگذاری نقشه...</p>,
  }
);

// Exports
export default DynamicLocationPicker;
export type { LocationPickerProps };
