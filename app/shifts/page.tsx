import type { Metadata } from 'next';
import { ShiftsView } from '@/app/_modules/shifts';

export const metadata: Metadata = {
  title: 'شیفت صندوق',
};

export default function ShiftsPage() {
  return <ShiftsView />;
}
