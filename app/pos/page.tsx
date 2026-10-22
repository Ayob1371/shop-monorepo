import type { Metadata } from 'next';
import { StaffGate } from '@/app/_modules/auth';
import { PosView } from '@/app/_modules/pos';

export const metadata: Metadata = {
  title: 'صندوق',
};

export default function PosPage() {
  return (
    <StaffGate>
      <PosView />
    </StaffGate>
  );
}
