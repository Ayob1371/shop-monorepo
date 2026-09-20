import type { Metadata } from 'next';
import { CartDrawer } from '@/app/_modules/cart';

export const metadata: Metadata = {
  title: 'سبد خرید | رستوران آرام',
};

export default function CartPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-surface p-4">
      <p className="text-sm text-ink-muted">از فروشگاه انتخاب کن — سبد این‌جا باز می‌شود</p>
    </main>
  );
}
