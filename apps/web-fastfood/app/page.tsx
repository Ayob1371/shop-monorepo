'use client';

// External Imports
import dynamic from 'next/dynamic';
import 'leaflet/dist/leaflet.css';

// Workspace Internal Imports
import { DynamicLocationPicker } from '@shop/module-delivery/client';

// Main Logic Implementation
export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 bg-gray-50">
      <div className="w-full max-w-3xl bg-white rounded-xl shadow-lg p-6">
        <h1 className="text-2xl font-bold text-gray-800 mb-6 text-center">
          سیستم مدیریت فست‌فود 🍔
        </h1>
        
        <h2 className="text-lg font-semibold text-gray-700 mb-4">
          انتخاب آدرس تحویل
        </h2>
        
        <DynamicLocationPicker onLocationSelect={(data) => console.log('Location selected:', data)} />
      </div>
    </main>
  );
}
