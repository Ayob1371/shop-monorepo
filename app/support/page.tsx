import type { Metadata } from 'next';
import { SiteNav } from '@ui';
import { SupportView } from '@/app/_modules/support';

export const metadata: Metadata = {
  title: 'پشتیبانی آرام',
  description: 'ثبت تیکت، پیگیری و امتیازدهی به پشتیبانی رستوران سنتی آرام',
};

export const dynamic = 'force-static';

export default function SupportPage() {
  return (
    <>
      <SiteNav />
      <SupportView />
    </>
  );
}
