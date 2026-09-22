import type { Metadata } from 'next';
import { PosView } from '@/app/_modules/pos';

export const metadata: Metadata = {
  title: 'صندوق',
};

export default function PosPage() {
  return <PosView />;
}
