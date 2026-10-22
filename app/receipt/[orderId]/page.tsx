import type { Metadata } from 'next';
import { ReceiptView } from '@/app/_modules/receipt';

export const metadata: Metadata = {
  title: 'فاکتور سفارش',
};

export default async function ReceiptPage({
  searchParams,
  params,
}: {
  searchParams: Promise<{ auto?: string }>;
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  const { auto } = await searchParams;
  return <ReceiptView orderId={decodeURIComponent(orderId)} auto={auto === '1'} />;
}
