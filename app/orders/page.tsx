import type { Metadata } from 'next';
import { SiteNav } from '@ui';
import { OrdersView } from '@/app/_modules/orders';

export const metadata: Metadata = {
  title: 'سفارش‌های من',
};

export default function OrdersPage() {
  return (
    <>
      <SiteNav />
      <OrdersView />
    </>
  );
}
