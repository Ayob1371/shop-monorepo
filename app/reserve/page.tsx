import type { Metadata } from 'next';
import { ReserveView } from '@/app/_modules/reservation';

export const metadata: Metadata = {
  title: 'رزرو تخت | رستوران آرام',
};

export default function ReservePage() {
  return <ReserveView />;
}
