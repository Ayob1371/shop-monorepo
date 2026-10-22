import type { Metadata } from 'next';
import { StaffGate } from '@/app/_modules/auth';
import { AdminView } from '@/app/_modules/admin';

export const metadata: Metadata = {
  title: 'پنل مدیریت',
};

export default function AdminPage() {
  return (
    <StaffGate>
      <AdminView />
    </StaffGate>
  );
}
