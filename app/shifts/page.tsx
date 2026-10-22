import type { Metadata } from 'next';
import { StaffGate } from '@/app/_modules/auth';
import { ShiftsView } from '@/app/_modules/shifts';

export const metadata: Metadata = {
  title: 'شیفت صندوق',
};

export default function ShiftsPage() {
  return (
    <StaffGate>
      <ShiftsView />
    </StaffGate>
  );
}
