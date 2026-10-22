import type { Metadata } from 'next';
import { StaffGate } from '@/app/_modules/auth';
import { KitchenBoard } from '@/app/_modules/kitchen';

export const metadata: Metadata = {
  title: 'آشپزخانه',
};

export default function KitchenPage() {
  return (
    <StaffGate>
      <KitchenBoard />
    </StaffGate>
  );
}
