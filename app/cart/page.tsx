import type { Metadata } from 'next';
import { SiteNav } from '@ui';
import { CartDrawer } from '@/app/_modules/cart';

export const metadata: Metadata = {
  title: 'سبد خرید',
};

export default function CartPage() {
  return (
    <>
      <SiteNav />
      <main className="grid min-h-[80dvh] place-items-center bg-surface p-4">
        <p className="text-sm text-ink-muted">از فروشگاه انتخاب کن — سبد این‌جا باز می‌شود</p>
      </main>
    </>
  );
}
