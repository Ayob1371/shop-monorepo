import type { Metadata } from 'next';
import { KitchenBoard } from '@/app/_modules/kitchen';

export const metadata: Metadata = {
  title: 'آشپزخانه',
};

export default function KitchenPage() {
  return <KitchenBoard />;
}
