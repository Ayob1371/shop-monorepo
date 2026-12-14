import type { Metadata } from 'next';
import { StaffGate } from '@/app/_modules/auth';
import { AccountingView } from '@/app/_modules/accounting/AccountingView';

export const metadata: Metadata = {
  title: 'حسابداری و دفترکل',
};

export default function AccountingPage() {
  return (
    <StaffGate>
      <AccountingView />
    </StaffGate>
  );
}
