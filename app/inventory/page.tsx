import type { Metadata } from 'next';
import { WarehouseView } from '@/app/_modules/warehouse';

export const metadata: Metadata = {
  title: 'انبار آرام',
};

export default function InventoryPage() {
  return <WarehouseView />;
}
