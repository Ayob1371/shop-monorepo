import type { Metadata } from 'next';
import { StaffGate } from '@/app/_modules/auth';
import { WorkspaceView } from '@/app/_modules/workspace';

export const metadata: Metadata = {
  title: 'مرکز مدیریت رستوران',
};

export default function DashboardPage() {
  return (
    <StaffGate>
      <WorkspaceView />
    </StaffGate>
  );
}
