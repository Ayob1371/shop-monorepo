import type { Metadata } from 'next';
import { StaffGate } from '@/app/_modules/auth';
import { WarehouseView } from '@/app/_modules/warehouse';

export const metadata: Metadata = {
  title: 'انبار آرام',
};

export default function InventoryPage() {
  return (
    <StaffGate>
      <WarehouseView />
    </StaffGate>
  );
}
