import type { Metadata } from 'next';
import { StaffGate } from '@/app/_modules/auth';
import { StaffView } from '@/app/_modules/staff';

export const metadata: Metadata = {
  title: 'مدیریت پرسنل',
};

export default function StaffPage() {
  return (
    <StaffGate>
      <StaffView />
    </StaffGate>
  );
}
