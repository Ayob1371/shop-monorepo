import type { Metadata } from 'next';
import { SiteNav } from '@ui';
import { ReserveView } from '@/app/_modules/reservation';

export const metadata: Metadata = {
  title: 'رزرو تخت',
};

export default function ReservePage() {
  return (
    <>
      <SiteNav />
      <ReserveView />
    </>
  );
}
