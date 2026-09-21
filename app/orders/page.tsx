import type { Metadata } from 'next';
import { OrdersView } from '@/app/_modules/orders';

export const metadata: Metadata = {
  title: 'سفارش‌های من | رستوران آرام',
};

export default function OrdersPage() {
  return <OrdersView />;
}
